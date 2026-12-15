import { Metadata } from 'next';
import AdminCouponsClientView from './AdminCouponsClientView';

export const metadata: Metadata = {
  title: 'Kuponlar | Otantikos Yönetim',
  description: 'İndirim kuponlarını yönetin.',
};

export const dynamic = 'force-dynamic';

export default function AdminCouponsPage() {
  return <AdminCouponsClientView />;
}
