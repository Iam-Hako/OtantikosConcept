'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useParams } from 'next/navigation';
import { productToMetaData, trackMetaEvent } from '@/lib/meta/pixel';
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

  // Meta: ürün görüntüleme (ürün değiştikçe bir kez)
  const trackedViewRef = useRef<string | null>(null);
  useEffect(() => {
    if (!product?.id || trackedViewRef.current === product.id) return;
    trackedViewRef.current = product.id;
    trackMetaEvent('ViewContent', productToMetaData(product));
  }, [product]);
  const [questions, setQuestions] = useState<Question[]>(initialQuestions);
  const [reviews, setReviews] = useState<Review[]>(initialReviews);
  const [isLoading, setIsLoading] = useState<boolean>(!initialProduct);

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
        <nav className="text-xs text-stone-500 flex items-center gap-1.5 min-w-0">
          <Link href="/" className="hover:text-[#e60012] transition whitespace-nowrap shrink-0">Ana Sayfa</Link>
          <span>/</span>
          {product.category && (
            <>
              <Link href={`/kategori/${product.category.slug}`} className="hover:text-[#e60012] transition whitespace-nowrap truncate max-w-[40%] sm:max-w-none">
                {product.category.name}
              </Link>
              <span>/</span>
            </>
          )}
          <span className="text-stone-900 font-semibold truncate min-w-0 max-w-xs">{product.name}</span>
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
                        ba