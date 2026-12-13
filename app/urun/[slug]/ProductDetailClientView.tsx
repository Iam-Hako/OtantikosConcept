'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useParams } from 'next/navigation';
import { 
  Star, 
  Heart, 
  ShoppingBag, 
  Truck, 
  RotateCcw, 
  ShieldCheck, 
  Sparkles, 
  Plus, 
  Minus, 
  HelpCircle, 
  MessageSquare, 
  Share2, 
  Play, 
  Eye, 
  Check, 
  Bell,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Volume2,
  VolumeX
} from 'lucide-react';
import { Product, ProductVariant, Question, Review } from '@/lib/types/ecommerce';
import { DataService } from '@/lib/data/store-data';
import { useCart } from '@/lib/store/cart-store';
import { useWishlist } from '@/lib/store/wishlist-store';
import { formatPrice, convertGoogleDriveVideoUrl, safeDecodeURIComponent } from '@/lib/utils/format';
import ProductCard from '@/components/ProductCard';
import { toast } from 'sonner';
import { trackMetaEvent } from '@/lib/analytics/meta-pixel';

interface ProductDetailClientViewProps {
  initialProduct: Product | null;
  initialAllProducts: Product[];
  initialQuestions: Question[];
  initialReviews: Review[];
  slug: string;
}

export default function ProductDetailClientView({
  initialProduct,
  initialAllProducts,
  initialQuestions,
  initialReviews,
  slug: initialSlug,
}: ProductDetailClientViewProps) {
  const params = useParams();
  const rawSlug = (params?.slug as string) || initialSlug || '';
  const slug = safeDecodeURIComponent(rawSlug);

  const { addItem } = useCart();
  const { toggleFavorite, isFavorite } = useWishlist();

  const [product, setProduct] = useState<Product | null>(initialProduct);
  const [allProducts, setAllProducts] = useState<Product[]>(initialAllProducts);
  const [selectedVariant, setSelectedVariant] = useState<ProductVariant | null>(
    initialProduct?.variants && initialProduct.variants.length > 0 ? initialProduct.variants[0] : null
  );
  const [activeImageIndex, setActiveImageIndex] = useState<number>(0);
  const initialValidImgs = (initialProduct?.images || []).filter(
    (img) => img.image_url && img.image_url !== '/images/logo.webp' && !img.image_url.endsWith('logo.webp')
  );
  const [activeMedia, setActiveMedia] = useState<'image' | 'video'>(
    initialValidImgs.length === 0 && initialProduct?.video_url ? 'video' : 'image'
  );
  const [isVideoMuted, setIsVideoMuted] = useState<boolean>(true);
  const [hasAudioTrack, setHasAudioTrack] = useState<boolean | null>(null);
  const videoPlayerRef = useRef<HTMLVideoElement>(null);
  const [quantity, setQuantity] = useState<number>(1);
  const [questions, setQuestions] = useState<Question[]>(initialQuestions);
  const [reviews, setReviews] = useState<Review[]>(initialReviews);
  const [isLoading, setIsLoading] = useState<boolean>(!initialProduct);

  // Meta Pixel: ürün görüntüleme (her ürün için bir kez)
  const viewedProductIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!product || viewedProductIdRef.current === product.id) return;
    viewedProductIdRef.current = product.id;
    const price = Number(product.variants?.[0]?.price_override ?? product.price) || 0;
    trackMetaEvent('ViewContent', {
      content_ids: [product.id],
      content_name: product.name,
      content_type: 'product',
      contents: [{ id: product.id, quantity: 1, item_price: price }],
      value: price,
      currency: 'TRY',
    });
  }, [product]);

  // Optical Lens Zoom State
  const [isZooming, setIsZooming] = useState<boolean>(false);
  const [zoomPos, setZoomPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const imageContainerRef = useRef<HTMLDivElement>(null);

  // In-Stock Alert Modal & Form State
  const [isStockAlertOpen, setIsStockAlertOpen] = useState<boolean>(false);
  const [stockAlertEmail, setStockAlertEmail] = useState<string>('');

  // Q&A and Review Form States
  const [newQuestionName, setNewQuestionName] = useState<string>('');
  const [newQuestionEmail, setNewQuestionEmail] = useState<string>('');
  const [newQuestionText, setNewQuestionText] = useState<string>('');
  const [activeAccordion, setActiveAccordion] = useState<string | null>(null);

  const [newReviewName, setNewReviewName] = useState<string>('');
  const [newReviewRating, setNewReviewRating] = useState<number>(5);
  const [newReviewComment, setNewReviewComment] = useState<string>('');

  useEffect(() => {
    async function loadProductData() {
      setIsLoading(true);
      try {
        const prod = await DataService.getProductBySlug(slug);
        const all = await DataService.getProducts();
        setAllProducts(all);

        if (prod) {
          setProduct(prod);
          if (prod.variants && prod.variants.length > 0) {
            setSelectedVariant(prod.variants[0]);
          }

          const validImgs = (prod.images || []).filter(
            (img) => img.image_url && img.image_url !== '/images/logo.webp' && !img.image_url.endsWith('logo.webp')
          );
          if (validImgs.length === 0 && prod.video_url) {
            setActiveMedia('video');
          } else {
            setActiveMedia('image');
          }

          // Fetch questions and reviews
          const [qList, rList] = await Promise.all([
            DataService.getQuestions(prod.id),
            DataService.getReviews(prod.id),
          ]);
          setQuestions(qList);
          setReviews(rList);
        }
      } finally {
        setIsLoading(false);
      }
    }

    if (slug && !initialProduct) {
      loadProductData();
    }
  }, [slug, initialProduct]);

  // Handle Optical Lens Mouse Movement
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!imageContainerRef.current) return;
    const rect = imageContainerRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setZoomPos({ x, y });
  };

  // Detect if video file has audio stream or is completely silent recording
  const detectAudioCapability = () => {
    const v = videoPlayerRef.current;
    if (!v) return;

    // 1. AudioTracks API (Safari / standard HTML5)
    if ((v as any).audioTracks && typeof (v as any).audioTracks.length === 'number') {
      const hasTracks = (v as any).audioTracks.length > 0;
      setHasAudioTrack(hasTracks);
      return;
    }

    // 2. Firefox mozHasAudio
    if (typeof (v as any).mozHasAudio !== 'undefined') {
      const hasMoz = Boolean((v as any).mozHasAudio);
      setHasAudioTrack(hasMoz);
      return;
    }

    // 3. captureStream API (Chromium / Firefox standard)
    try {
      const getStream = (v as any).captureStream || (v as any).mozCaptureStream;
      if (typeof getStream === 'function') {
        const stream = getStream.call(v);
        if (stream && typeof stream.getAudioTracks === 'function') {
          const audioTracks = stream.getAudioTracks();
          setHasAudioTrack(audioTracks.length > 0);
          return;
        }
      }
    } catch {
      // Fallback if captureStream is restricted or throws
    }

    // 4. Chromium webkitAudioDecodedByteCount
    if (typeof (v as any).webkitAudioDecodedByteCount !== 'undefined') {
      const audioBytes = (v as any).webkitAudioDecodedByteCount;
      const videoBytes = (v as any).webkitVideoDecodedByteCount;
      if (videoBytes > 0 && audioBytes === 0) {
        setHasAudioTrack(false);
      } else if (audioBytes > 0) {
        setHasAudioTrack(true);
      }
    }
  };

  // Video Sound Control: Unmute / Mute Toggle with Volume Restore
  const handleToggleSound = (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (hasAudioTrack === false) {
      toast.info('Bu video sessiz çekimdir.', {
        description: 'Yüklenen bu video dosyasında ses kaydı (mikrofon) bulunmamaktadır. Cihazınızdan mikrofonu açık olarak çekilmiş bir video yüklendiğinde sesi tam çalacaktır.',
      });
      return;
    }
    if (videoPlayerRef.current) {
      const nextMuted = !videoPlayerRef.current.muted;
      videoPlayerRef.current.muted = nextMuted;
      setIsVideoMuted(nextMuted);
      if (!nextMuted) {
        videoPlayerRef.current.volume = 1.0;
        videoPlayerRef.current.play().catch(() => {});
        toast.success('Ses açıldı!');
      } else {
        toast.info('Ses kapatıldı.');
      }
    }
  };

  // Ensure Video Audio plays or gracefully offers Unmute
  useEffect(() => {
    if (activeMedia === 'video' && videoPlayerRef.current) {
      videoPlayerRef.current.muted = isVideoMuted;
      videoPlayerRef.current.play().catch(() => {});
    }
  }, [activeMedia, product?.video_url, isVideoMuted]);

  const handleSelectVariant = (variant: ProductVariant) => {
    setSelectedVariant(variant);
    if (variant.image_url && product?.images) {
      const filteredImgs = product.images.filter(
        (img) => img.image_url && img.image_url !== '/images/logo.webp' && !img.image_url.endsWith('logo.webp')
      );
      const imgIdx = filteredImgs.findIndex((img) => img.image_url === variant.image_url);
      if (imgIdx > -1) {
        setActiveMedia('image');
        setActiveImageIndex(imgIdx);
      }
    }
  };

  const handleStockAlertSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockAlertEmail || !product) return;
    toast.success('Haber verme talebiniz kaydedildi!', {
      description: `${product.name} stoğa girdiği an ${stockAlertEmail} adresine e-posta gönderilecektir.`,
    });
    setIsStockAlertOpen(false);
    setStockAlertEmail('');
  };

  const handleQuestionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuestionText || !product) return;
    await DataService.addQuestion(
      product.id,
      newQuestionName || 'İsimsiz Müşteri',
      newQuestionEmail,
      newQuestionText
    );
    toast.success('Sorunuz yöneticiye iletildi!', {
      description: 'Yönetici onayından sonra ürün sayfasında yanıtıyla birlikte yayınlanacaktır.',
    });
    setNewQuestionText('');
    setNewQuestionName('');
    setNewQuestionEmail('');
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newReviewComment || !product) return;
    const newRev = await DataService.addReview(
      product.id,
      newReviewName || 'Müşteri',
      newReviewRating,
      newReviewComment
    );
    setReviews((prev) => [newRev, ...prev]);
    toast.success('Değerlendirmeniz için teşekkür ederiz!');
    setNewReviewComment('');
    setNewReviewName('');
  };

  if (isLoading) {
    return (
      <div className="bg-white min-h-screen">
        <div className="w-full max-w-[1840px] mx-auto px-4 py-20 text-center">
          <div className="w-12 h-12 border-4 border-[#e60012] border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-sm font-semibold text-stone-600">Ürün detayları yükleniyor...</p>
        </div>
      </div>
    );
  }

  if (!product || product.is_active === false) {
    return (
      <div className="bg-white min-h-screen">
        <div className="w-full max-w-[1840px] mx-auto px-4 py-20 text-center">
          <h2 className="text-2xl font-bold text-stone-900 mb-2">Ürün Bulunamadı</h2>
          <p className="text-xs text-stone-500 mb-6">Aradığınız ürün kaldırılmış veya bağlantı değişmiş olabilir.</p>
          <Link href="/kategori/tum-urunler" className="px-5 py-2.5 bg-[#e60012] hover:bg-[#c90010] text-white text-xs font-bold rounded-xl transition">
            Koleksiyona Dön
          </Link>
        </div>
      </div>
    );
  }

  const isStoreOnly = product.is_published === false;
  const currentPrice = selectedVariant?.price_override ?? product.price;
  const isProductOutOfStock = Number(product.stock) <= 0;
  const currentStock = (isProductOutOfStock || isStoreOnly)
    ? 0
    : selectedVariant
    ? Math.min(Number(product.stock), Number(selectedVariant.stock))
    : Number(product.stock);
  const currentSKU = selectedVariant?.sku || product.sku;
  const isOutOfStock = isProductOutOfStock || currentStock <= 0;

  const validImages = (product.images || []).filter(
    (img) => img.image_url && img.image_url !== '/images/logo.webp' && !img.image_url.endsWith('logo.webp')
  );
  const hasValidImages = validImages.length > 0;
  const hasVideo = Boolean(product.video_url && product.video_url.trim());
  const currentActiveImage = validImages[activeImageIndex]?.image_url || validImages[0]?.image_url;

  const isDirectVideo = (url?: string | null) => {
    if (!url) return false;
    const clean = url.split('?')[0].toLowerCase();
    return (
      clean.endsWith('.mp4') ||
      clean.endsWith('.webm') ||
      clean.endsWith('.mov') ||
      clean.endsWith('.ogg') ||
      url.includes('/storage/v1/object/public/') ||
      url.includes('supabase.co/storage')
    );
  };

  const isShowingVideo = activeMedia === 'video' || (!hasValidImages && hasVideo);

  const similarProducts = allProducts
    .filter((p) => p.id !== product.id && (p.category_id === product.category_id || p.is_featured))
    .slice(0, 4);

  return (
    <div className="bg-white min-h-screen">
      <div className="w-full max-w-[1840px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-12">
        
        {/* 1. BREADCRUMBS */}
        <nav className="text-xs text-stone-500 flex items-center gap-1.5">
          <Link href="/" className="hover:text-[#e60012] transition">Ana Sayfa</Link>
          <span>/</span>
          {product.category && (
            <>
              <Link href={`/kategori/${product.category.slug}`} className="hover:text-[#e60012] transition">
                {product.category.name}
              </Link>
              <span>/</span>
            </>
          )}
          <span className="text-stone-900 font-semibold truncate max-w-xs">{product.name}</span>
        </nav>

        {/* 2. PRODUCT MAIN GALLERY & BUYING PANEL */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          
          {/* Left Column: Gallery & Video & Optical Loupe Zoom (7 Cols) */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-col-reverse sm:flex-row gap-4">
              
              {/* Thumbnails list */}
              {((validImages.length > 1) || (hasVideo && hasValidImages)) && (
                <div className="flex sm:flex-col gap-3 overflow-x-auto sm:overflow-y-auto max-h-[500px] shrink-0 pb-2 sm:pb-0">
                  
                  {/* Video Thumbnail Button */}
                  {hasVideo && (
                    <button
                      onClick={() => setActiveMedia('video')}
                      className={`relative w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden border-2 transition shrink-0 bg-stone-900 flex flex-col items-center justify-center gap-1 group ${
                        isShowingVideo ? 'border-[#e60012] ring-2 ring-red-500/30' : 'border-stone-700 hover:border-stone-500'
                      }`}
                      title="Tanıtım Videosunu İzle"
                    >
                      <div className="w-7 h-7 rounded-full bg-[#e60012] text-white flex items-center justify-center group-hover:scale-110 transition shadow-md">
                        <Play className="w-4 h-4 fill-white ml-0.5" />
                      </div>
                      <span className="text-[9px] font-bold text-[#e60012] tracking-wider uppercase">Video</span>
                    </button>
                  )}

                  {/* Photo Thumbnails */}
                  {validImages.map((img, idx) => (
                    <button
                      key={idx}
                      onClick={() => {
                        setActiveMedia('image');
                        setActiveImageIndex(idx);
                        if (product.variants && product.variants.length > 0) {
                          const matchedVar = product.variants.find((v) => v.image_url === img.image_url);
                          if (matchedVar) setSelectedVariant(matchedVar);
                        }
                      }}
                      className={`relative w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden border-2 transition shrink-0 bg-white ${
                        !isShowingVideo && activeImageIndex === idx
                          ? 'border-[#e60012] ring-2 ring-red-500/20'
                          : 'border-stone-200 hover:border-stone-400'
                      }`}
                      title={`${idx + 1}. Görsel`}
                    >
                      <Image
                        src={img.image_url}
                        alt={img.alt_text || `${product.name} - ${idx + 1}. Görsel`}
                        fill
                        unoptimized={Boolean(img.image_url?.startsWith('/images/katalog/'))}
                        className="object-cover"
                      />
                      {validImages.length > 1 && (
                        <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded-md bg-stone-900/75 text-white text-[9px] font-bold tabular-nums leading-none">
                          {idx + 1}
                        </span>
                      )}
                    </button>
                  ))}
              </div>
            )}

            {/* Main Showcase (Video Player or Optical Lens Zoom Photo) */}
            <div 
              ref={imageContainerRef}
              onMouseEnter={() => !isShowingVideo && setIsZooming(true)}
              onMouseLeave={() => !isShowingVideo && setIsZooming(false)}
              onMouseMove={!isShowingVideo ? handleMouseMove : undefined}
              className={`relative flex-1 aspect-square ${isShowingVideo ? 'bg-stone-950' : 'bg-white'} rounded-3xl overflow-hidden border border-stone-200 shadow-xs group`}
            >
              {isShowingVideo ? (
                // Direct Video Player or Embed with Crystal-Clear Audio Controls
                <div className="relative w-full h-full flex items-center justify-center bg-black group/video">
                  {isDirectVideo(product.video_url) ? (
                    <>
                      <video
                        ref={videoPlayerRef}
                        src={product.video_url!}
                        controls
                        autoPlay
                        playsInline
                        crossOrigin="anonymous"
                        muted={isVideoMuted}
                        className="w-full h-full object-contain cursor-pointer"
                        onClick={handleToggleSound}
                        onLoadedMetadata={detectAudioCapability}
                        onCanPlay={detectAudioCapability}
                        onPlaying={detectAudioCapability}
                        onTimeUpdate={detectAudioCapability}
                        onVolumeChange={() => {
                          if (videoPlayerRef.current) {
                            setIsVideoMuted(videoPlayerRef.current.muted || videoPlayerRef.current.volume === 0);
                          }
                          detectAudioCapability();
                        }}
                      />

                      {/* Prominent Floating Sound Toggle Button */}
                      <button
                        type="button"
                        onClick={handleToggleSound}
                        className={`absolute bottom-16 right-4 sm:bottom-14 sm:right-6 z-20 px-3.5 py-2 rounded-full font-bold text-xs flex items-center gap-2 shadow-2xl backdrop-blur-md transition-all duration-200 cursor-pointer ${
                          hasAudioTrack === false
                            ? 'bg-stone-900/85 text-stone-300 border border-stone-700/60 hover:bg-stone-900'
                            : isVideoMuted
                            ? 'bg-rose-600/95 hover:bg-rose-600 text-white animate-pulse ring-2 ring-white/50 scale-105'
                            : 'bg-black/75 hover:bg-black/90 text-white border border-white/20'
                        }`}
                        title={
                          hasAudioTrack === false
                            ? 'Bu videoda ses kaydı bulunmuyor (Sessiz Çekim)'
                            : isVideoMuted
                            ? 'Sesi Aç (Videoyu Sesli Dinle)'
                            : 'Sesi Kapat'
                        }
                      >
                        {hasAudioTrack === false ? (
                          <>
                            <VolumeX className="w-4 h-4 text-stone-400" />
                            <span>🔇 Sessiz Çekim (Ses Yok)</span>
                          </>
                        ) : isVideoMuted ? (
                          <>
                            <VolumeX className="w-4 h-4 text-white" />
                            <span>🔊 Sesi Aç</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-4 h-4 text-emerald-400" />
                            <span>Ses Açık</span>
                          </>
                        )}
                      </button>
                    </>
                  ) : (
                    <iframe
                      src={convertGoogleDriveVideoUrl(product.video_url!)}
                      title={`${product.name} Video`}
                      className="w-full h-full border-0"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; volume; fullscreen"
                      allowFullScreen
                    />
                  )}
                </div>
              ) : hasValidImages ? (
                // Photo with Optical Loupe Lens Zoom
                <div className="relative w-full h-full cursor-crosshair bg-white">
                  <Image
                    src={currentActiveImage}
                    alt={product.name}
                    fill
                    quality={95}
                    unoptimized={Boolean(currentActiveImage?.startsWith('/images/katalog/'))}
                    className="object-cover"
                    priority
                  />

                  {/* Optical Loupe Lens Overlay */}
                  {isZooming && (
                    <div
                      className="absolute inset-0 pointer-events-none hidden md:block bg-no-repeat rounded-3xl transition-transform duration-75"
                      style={{
                        backgroundImage: `url(${currentActiveImage})`,
                        backgroundPosition: `${zoomPos.x}% ${zoomPos.y}%`,
                        backgroundSize: '250%',
                      }}
                    />
                  )}

                  {/* Image Counter Pill */}
                  {validImages.length > 1 && (
                    <div className="absolute top-3 left-3 bg-stone-900/75 text-white text-[11px] font-bold tabular-nums px-2.5 py-1 rounded-full">
                      {activeImageIndex + 1} / {validImages.length}
                    </div>
                  )}

                  {/* Hover Badge */}
                  <div className="absolute bottom-3 right-3 bg-stone-900/70 backdrop-blur-xs text-white text-[10px] font-semibold px-2.5 py-1 rounded-full flex items-center gap-1 opacity-80 group-hover:opacity-100 transition">
                    <Eye className="w-3 h-3 text-[#e60012]" />
                    <span>Büyütmek için üzerine gelin</span>
                  </div>
                </div>
              ) : (
                // No Media Placeholder
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-stone-100 text-stone-400">
                  <Sparkles className="w-12 h-12 text-stone-300 mb-2" />
                  <span className="text-xs font-semibold text-stone-500">{product.name}</span>
                  <span className="text-[11px] text-stone-400 mt-1">Görsel yakında eklenecektir</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Buying Box & Specifications (5 Cols) */}
        <div className="lg:col-span-5 space-y-6">
          
          {/* Header & Badges */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#e60012]">
                {product.category?.name || 'Koleksiyon'}
              </span>
              <span className="text-[11px] text-stone-400 font-mono">
                SKU: {currentSKU}
              </span>
            </div>

            <h1 className="text-xl sm:text-2xl font-serif font-black text-stone-900 mt-1 leading-snug">
              {product.name}
            </h1>

            {/* Ratings & Question count */}
            <div className="flex items-center gap-3 mt-2 text-xs">
              <div className="flex items-center text-amber-500">
                <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                <span className="font-bold ml-1 text-stone-800">{product.rating}</span>
              </div>
              <span className="text-stone-300">|</span>
              <a href="#yorumlar" className="text-stone-500 hover:text-[#e60012] transition underline">
                {reviews.length} Değerlendirme
              </a>
              <span className="text-stone-300">|</span>
              <a href="#sorular" className="text-stone-500 hover:text-[#e60012] transition underline">
                {questions.length} Soru & Cevap
              </a>
            </div>
          </div>

          {/* Net Price & Stock Box */}
          <div className="p-5 bg-stone-50 rounded-2xl border border-stone-200">
            <div className="flex items-baseline justify-between">
              <div>
                <span className="text-xs text-stone-500 block">Doğrudan Net Fiyat (KDV Dahil):</span>
                <span className="text-3xl font-serif font-black text-[#e60012]">
                  {formatPrice(currentPrice)}
                </span>
              </div>
              <div className="text-right">
                {isStoreOnly ? (
                  <span className="inline-block px-3 py-1 bg-amber-100 text-amber-800 text-xs font-bold rounded-full">
                    🏪 Yalnızca Mağaza Satışı
                  </span>
                ) : isOutOfStock ? (
                  <span className="inline-block px-3 py-1 bg-rose-100 text-rose-700 text-xs font-bold rounded-full">
                    Tükendi
                  </span>
                ) : (
                  <span className="inline-block px-3 py-1 bg-emerald-100 text-emerald-800 text-xs font-bold rounded-full">
                    ✓ Hızlı Gönderim
                  </span>
                )}
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-stone-200 text-[11px] text-stone-600 flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-medium">
                <CreditCard className="w-3.5 h-3.5 text-[#e60012]" />
                <span>iyzico ile kartlara taksit seçenekleri</span>
              </span>
              <span className="font-bold text-stone-700">Net Fiyat Garantisi</span>
            </div>
          </div>

          {/* Dynamic Variant Selector */}
          {product.variants && product.variants.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-bold text-stone-900">
                  Seçenek / {product.variants[0].name}:{' '}
                  <strong className="text-[#e60012]">{selectedVariant?.value}</strong>
                </label>
                {product.variants.length > 1 && (
                  <span className="text-[11px] text-stone-500 font-medium tabular-nums">
                    {product.variants.length} Model
                  </span>
                )}
              </div>
              <div
                className={`flex flex-wrap gap-2 ${
                  product.variants.length > 12 ? 'max-h-64 overflow-y-auto pr-1.5 py-0.5' : ''
                }`}
              >
                {product.variants.map((variant) => {
                  const isSelected = selectedVariant && (
                    (selectedVariant.id && variant.id && selectedVariant.id === variant.id) ||
                    (selectedVariant.value === variant.value && selectedVariant.name === variant.name)
                  );
                  const isVarOut = isProductOutOfStock || Number(variant.stock) <= 0;

                  return (
                    <button
                      key={variant.id || variant.value}
                      onClick={() => handleSelectVariant(variant)}
                      className={`px-4 py-2.5 rounded-xl text-xs font-semibold border transition flex items-center gap-2 ${
                        isSelected
                          ? 'border-[#e60012] bg-[#e60012] text-white shadow-xs font-bold'
                          : 'border-stone-200 bg-white text-stone-800 hover:border-stone-400'
                      } ${isVarOut ? 'opacity-40 line-through' : ''}`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" />}
                      <span>{variant.value}</span>
                      {variant.price_override && variant.price_override !== product.price && (
                        <span className={`text-[10px] ${isSelected ? 'text-red-100' : 'text-stone-400'}`}>
                          ({formatPrice(variant.price_override)})
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Short Description */}
          {product.short_description && (
            <p className="text-xs text-stone-600 leading-relaxed bg-white p-3.5 rounded-xl border border-stone-200">
              {product.short_description}
            </p>
          )}

          {/* Add to Cart / Out of Stock / Store Only Actions */}
          <div className="space-y-3 pt-2">
            {isStoreOnly ? (
              <div className="space-y-3 p-4 rounded-2xl bg-amber-50 border border-amber-200">
                <div className="flex items-center gap-2 text-amber-900 font-bold text-xs">
                  <span>🏪 Yalnızca Tahtakale Mağaza Satışı</span>
                </div>
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  Bu ürün şu an yalnızca Eminönü / Tahtakale fiziki mağazamızda satışa sunulmuş olup, online kargo gönderimine kapalıdır. Mağazamızdan hemen teslim alabilirsiniz.
                </p>
                <div className="flex gap-2.5">
                  <a
                    href={`https://wa.me/905374676590?text=${encodeURIComponent(`Merhaba Otantikos Concept, "${product.name}" ürününüz hakkında mağazadan teslimat veya toptan bilgi almak istiyorum.`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-md transition flex items-center justify-center gap-2"
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>WhatsApp ile Mağazadan Bilgi Al</span>
                  </a>
                  <button
                    onClick={() => toggleFavorite(product)}
                    className="p-3 rounded-xl border border-stone-300 hover:border-rose-400 text-stone-700 hover:text-rose-600 bg-white transition"
                    aria-label="Favoriye Ekle"
                  >
                    <Heart className={`w-5 h-5 ${isFavorite(product.id) ? 'fill-rose-500 text-rose-500' : ''}`} />
                  </button>
                </div>
              </div>
            ) : !isOutOfStock ? (
              <div className="flex gap-3">
                {/* Stepper */}
                <div className="flex items-center border border-stone-300 rounded-xl bg-white px-2">
                  <button
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    disabled={quantity <= 1}
                    className="p-2 text-stone-600 hover:text-[#e60012] disabled:opacity-30 transition"
                    aria-label="Adet Azalt"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-8 text-center text-xs font-bold text-stone-900">{quantity}</span>
                  <button
                    onClick={() => setQuantity(Math.min(currentStock, quantity + 1))}
                    disabled={quantity >= currentStock}
                    className="p-2 text-stone-600 hover:text-[#e60012] disabled:opacity-30 transition"
                    aria-label="Adet Artır"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Main CTA */}
                <button
                  onClick={() => addItem(product, selectedVariant, quantity)}
                  className="flex-1 py-3.5 px-6 bg-[#e60012] hover:bg-[#c90010] text-white font-bold text-xs rounded-xl shadow-md transition flex items-center justify-center gap-2 hover:scale-[1.01] active:scale-[0.99]"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>Sepete Ekle</span>
                </button>

                {/* Wishlist Button */}
                <button
                  onClick={() => toggleFavorite(product)}
                  className="p-3.5 rounded-xl border border-stone-300 hover:border-rose-400 text-stone-700 hover:text-rose-600 bg-white transition"
                  aria-label="Favoriye Ekle"
                >
                  <Heart className={`w-5 h-5 ${isFavorite(product.id) ? 'fill-rose-500 text-rose-500' : ''}`} />
                </button>
              </div>
            ) : (
              /* Out of Stock "Gelince Haber Ver" Flow */
              <div className="space-y-2">
                <button
                  onClick={() => setIsStockAlertOpen(true)}
                  className="w-full py-3.5 px-6 bg-stone-900 hover:bg-stone-800 text-white font-bold text-xs rounded-xl shadow-md transition flex items-center justify-center gap-2"
                >
                  <Bell className="w-4 h-4 text-amber-400" />
                  <span>Gelince Haber Ver</span>
                </button>
                <p className="text-[11px] text-center text-stone-500">
                  Bu ürün şu anda tükenmiştir. Stoğa girdiğinde e-posta bildirimi alabilirsiniz.
                </p>
              </div>
            )}
          </div>

          {/* Trust Value Badges & iyzico Assurance */}
          <div className="space-y-2.5 pt-4 border-t border-stone-200 text-xs">
            <div className="p-3 rounded-2xl bg-stone-50 border border-stone-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="text-[11px] text-stone-700 font-semibold">iyzico Güvenli Ödeme & 256-Bit SSL</span>
              </div>
              <div className="relative h-6 w-32 shrink-0">
                <Image
                  src="/images/iyzico/iyzico_ile_ode_colored_horizontal.svg"
                  alt="iyzico ile Güvenli Öde"
                  fill
                  className="object-contain object-right"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex items-center gap-2.5 p-3 rounded-xl bg-white border border-stone-200">
                <Truck className="w-4 h-4 text-[#e60012] shrink-0" />
                <div>
                  <span className="font-bold text-stone-900 block text-[11px]">Hızlı Sevkiyat</span>
                  <span className="text-[10px] text-stone-500">Doğrudan Hızlı Kargo</span>
                </div>
              </div>
              <div className="flex items-center gap-2.5 p-3 rounded-xl bg-white border border-stone-200">
                <RotateCcw className="w-4 h-4 text-[#e60012] shrink-0" />
                <div>
                  <span className="font-bold text-stone-900 block text-[11px]">14 Gün İade</span>
                  <span className="text-[10px] text-stone-500">Kolay RMA Masası</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 3. DYNAMIC TECHNICAL SPECIFICATIONS TABLE (Dynamic Spec Builder Output) */}
      <section className="bg-white rounded-3xl border border-stone-200 p-6 sm:p-10 shadow-xs space-y-6">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#e60012]">
            <Sparkles className="w-4 h-4" />
            <span>Detaylı Ürün Analizi</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-serif font-black text-stone-900 mt-1">
            Teknik Özellikler ve Ürün Açıklaması
          </h2>
        </div>

        <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
          {product.description}
        </p>

        {product.specifications && product.specifications.length > 0 && (
          <div className="mt-6 border border-stone-200 rounded-2xl overflow-hidden">
            <div className="bg-stone-100/70 px-4 py-3 border-b border-stone-200 text-xs font-bold text-stone-900 uppercase tracking-wider">
              Ürün Teknik Özellikler Tablosu
            </div>
            <div className="divide-y divide-stone-100 text-xs">
              {product.specifications.map((spec, idx) => (
                <div
                  key={idx}
                  className={`grid grid-cols-1 sm:grid-cols-3 p-3.5 ${
                    idx % 2 === 0 ? 'bg-white' : 'bg-stone-50/50'
                  }`}
                >
                  <span className="font-bold text-stone-800 sm:col-span-1">{spec.spec_key}</span>
                  <span className="text-stone-600 sm:col-span-2 mt-0.5 sm:mt-0">{spec.spec_value}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 4. PRODUCT Q&A ACCORDION */}
      <section id="sorular" className="bg-white rounded-3xl border border-stone-200 p-6 sm:p-10 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-[#e60012]">Müşteri Soruları</span>
            <h2 className="text-xl sm:text-2xl font-serif font-black text-stone-900 mt-1">
              Soru & Cevap ({questions.length})
            </h2>
          </div>
        </div>

        {/* Existing Q&A List */}
        <div className="space-y-3">
          {questions.length === 0 ? (
            <p className="text-xs text-stone-500 py-2">
              Bu ürün hakkında henüz soru sorulmamış. İlk soruyu aşağıdaki formdan iletebilirsiniz.
            </p>
          ) : (
            questions.map((q) => {
              const isOpen = activeAccordion === q.id;
              return (
                <div key={q.id} className="border border-stone-200 rounded-2xl overflow-hidden">
                  <button
                    onClick={() => setActiveAccordion(isOpen ? null : q.id)}
                    className="w-full p-4 text-left bg-stone-50/60 hover:bg-stone-100 flex items-center justify-between gap-4 transition"
                  >
                    <div className="flex items-start gap-2.5">
                      <HelpCircle className="w-4 h-4 text-[#e60012] shrink-0 mt-0.5" />
                      <div>
                        <h4 className="text-xs font-bold text-stone-900">{q.question_text}</h4>
                        <span className="text-[10px] text-stone-400">{q.user_name} • {new Date(q.created_at).toLocaleDateString('tr-TR')}</span>
                      </div>
                    </div>
                    {isOpen ? <ChevronUp className="w-4 h-4 text-stone-500" /> : <ChevronDown className="w-4 h-4 text-stone-500" />}
                  </button>

                  {isOpen && (
                    <div className="p-4 bg-white border-t border-stone-200 text-xs text-stone-700 space-y-1 animate-slide-down">
                      <div className="flex items-center gap-1.5 text-emerald-800 font-bold text-[11px]">
                        <Check className="w-3.5 h-3.5" />
                        <span>Yetkili Yanıtı:</span>
                      </div>
                      <p className="pl-5 leading-relaxed text-stone-600">
                        {q.answer_text || 'Bu soru inceleniyor, yanıt yakında eklenecektir.'}
                      </p>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Ask Question Form */}
        <form onSubmit={handleQuestionSubmit} className="pt-6 border-t border-stone-200 space-y-3 bg-stone-50 p-5 rounded-2xl">
          <h4 className="text-xs font-bold text-stone-900">Ürün Hakkında Soru Sorun</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder="Adınız Soyadınız"
              value={newQuestionName}
              onChange={(e) => setNewQuestionName(e.target.value)}
              className="text-xs p-2.5 bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-[#e60012]"
            />
            <input
              type="email"
              placeholder="E-Posta Adresiniz (Cevap iletilsin)"
              value={newQuestionEmail}
              onChange={(e) => setNewQuestionEmail(e.target.value)}
              className="text-xs p-2.5 bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-[#e60012]"
            />
          </div>
          <textarea
            required
            rows={2}
            placeholder="Sorunuzu buraya yazın..."
            value={newQuestionText}
            onChange={(e) => setNewQuestionText(e.target.value)}
            className="w-full text-xs p-2.5 bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-[#e60012]"
          />
          <button
            type="submit"
            className="px-5 py-2.5 bg-stone-900 hover:bg-[#e60012] text-white text-xs font-bold rounded-lg transition"
          >
            Soruyu Gönder
          </button>
        </form>
      </section>

      {/* 5. CUSTOMER REVIEWS & RATINGS */}
      <section id="yorumlar" className="bg-white rounded-3xl border border-stone-200 p-6 sm:p-10 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-[#e60012]">Deneyimler</span>
            <h2 className="text-xl sm:text-2xl font-serif font-black text-stone-900 mt-1">
              Müşteri Değerlendirmeleri ({reviews.length})
            </h2>
          </div>
          <div className="flex items-center gap-2 bg-stone-50 px-4 py-2 rounded-xl border border-stone-200">
            <Star className="w-5 h-5 fill-amber-400 text-amber-400" />
            <span className="text-lg font-black text-stone-900">{product.rating}</span>
            <span className="text-xs text-stone-500">/ 5.0 Genel Memnuniyet</span>
          </div>
        </div>

        {/* Reviews List */}
        <div className="divide-y divide-stone-100">
          {reviews.length === 0 ? (
            <p className="text-xs text-stone-500 py-4">
              Bu ürün için henüz yorum yapılmamış. İlk yorumu siz yazın!
            </p>
          ) : (
            reviews.map((rev) => (
              <div key={rev.id} className="py-4 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-stone-900">{rev.user_name}</span>
                  <span className="text-[10px] text-stone-400">
                    {new Date(rev.created_at).toLocaleDateString('tr-TR')}
                  </span>
                </div>
                <div className="flex items-center text-amber-400">
                  {[...Array(5)].map((_, i) => (
                    <Star
                      key={i}
                      className={`w-3.5 h-3.5 ${
                        i < rev.rating ? 'fill-amber-400' : 'text-stone-300'
                      }`}
                    />
                  ))}
                </div>
                <p className="text-xs text-stone-600 leading-relaxed">{rev.comment}</p>
              </div>
            ))
          )}
        </div>

        {/* Submit Review Form */}
        <form onSubmit={handleReviewSubmit} className="pt-6 border-t border-stone-200 space-y-3 bg-stone-50 p-5 rounded-2xl">
          <h4 className="text-xs font-bold text-stone-900">Ürünü Değerlendirin</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder="Adınız Soyadınız"
              value={newReviewName}
              onChange={(e) => setNewReviewName(e.target.value)}
              className="text-xs p-2.5 bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-[#e60012]"
            />
            <div className="flex items-center gap-2 bg-white px-3 py-2 border border-stone-300 rounded-lg">
              <span className="text-xs text-stone-600">Puanınız:</span>
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setNewReviewRating(star)}
                    className="p-0.5"
                  >
                    <Star
                      className={`w-4 h-4 ${
                        star <= newReviewRating ? 'fill-amber-400 text-amber-400' : 'text-stone-300'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>
          <textarea
            required
            rows={2}
            placeholder="Ürün hakkındaki yorum ve deneyiminiz..."
            value={newReviewComment}
            onChange={(e) => setNewReviewComment(e.target.value)}
            className="w-full text-xs p-2.5 bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-[#e60012]"
          />
          <button
            type="submit"
            className="px-5 py-2.5 bg-[#e60012] hover:bg-[#c90010] text-white text-xs font-bold rounded-lg transition"
          >
            Yorumu Gönder
          </button>
        </form>
      </section>

      {/* 6. SIMILAR PRODUCTS RECOMMENDATION */}
      {similarProducts.length > 0 && (
        <section className="space-y-6 pt-6">
          <h2 className="text-xl sm:text-2xl font-serif font-black text-stone-900">
            Benzer Ürünler
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
            {similarProducts.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* 7. IN-STOCK ALERT MODAL */}
      {isStockAlertOpen && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 animate-slide-up">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#e60012] font-bold text-sm">
                <Bell className="w-5 h-5" />
                <span>Gelince Haber Ver</span>
              </div>
              <button onClick={() => setIsStockAlertOpen(false)} className="p-1 text-stone-400 hover:text-stone-700 text-base font-bold">
                ✕
              </button>
            </div>

            <p className="text-xs text-stone-600">
              <strong>{product.name}</strong> stoğa girdiğinde anında haberdar olmak için e-posta adresinizi bırakın.
            </p>

            <form onSubmit={handleStockAlertSubmit} className="space-y-3">
              <input
                type="email"
                required
                placeholder="E-Posta Adresiniz"
                value={stockAlertEmail}
                onChange={(e) => setStockAlertEmail(e.target.value)}
                className="w-full text-xs p-3 bg-stone-50 border border-stone-300 rounded-xl focus:outline-none focus:border-[#e60012]"
              />
              <button
                type="submit"
                className="w-full py-3 bg-[#e60012] hover:bg-[#c90010] text-white text-xs font-bold rounded-xl transition"
              >
                Bildirim Talebi Oluştur
              </button>
            </form>
          </div>
        </div>
      )}

    </div>
    </div>
  );
}

