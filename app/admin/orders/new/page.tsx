import { prisma } from '@/lib/prisma';
import ManualOrderForm from './ManualOrderForm';
import { requireAdminPage } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function NewManualOrderPage() {
  await requireAdminPage();
  const initialProducts = (
    await prisma.product.findMany({
      where: { isActive: true, isArchived: false, isDeleted: false },
      select: {
        id: true,
        name: true,
        slug: true,
        sku: true,
        priceInside: true,
        priceOutside: true,
        stock: true,
        images: true,
      },
      orderBy: { totalOrdersCount: 'desc' },
      take: 20,
    })
  ).map((p) => ({
    ...p,
    priceInside: Number(p.priceInside),
    priceOutside: Number(p.priceOutside),
  }));

  return (
    <div className="max-w-5xl mx-auto">
      <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-amber-800 mb-1">
        Order Desk
      </p>
      <h1 className="text-3xl font-serif font-bold text-stone-900 mb-6">Create Manual Order</h1>
      <ManualOrderForm products={initialProducts} />
    </div>
  );
}
