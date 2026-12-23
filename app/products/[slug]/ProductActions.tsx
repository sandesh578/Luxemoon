'use client';
import { useState } from 'react';
import { Minus, Plus, MessageCircle, Check, Link as LinkIcon } from 'lucide-react';
import { useCart, useConfig } from '@/components/Providers';
import { Product } from '@/components/Providers';
import { buildWhatsAppUrl, renderWhatsAppTemplate, resolveWhatsAppTemplates } from '@/lib/whatsapp';
import { WhatsAppQuickOrderModal } from '@/components/WhatsAppQuickOrderModal';

export const ProductActions = ({ product }: { product: Product }) => {
  const [qty, setQty] = useState(1);
  const { addToCart } = useCart();
  const config = useConfig();
  const [copied, setCopied] = useState(false);
  const [waOpen, setWaOpen] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy', err);
    }
  };

  const handleWhatsAppShare = () => {
    const templates = resolveWhatsAppTemplates(config.whatsappTemplates);
    const text = renderWhatsAppTemplate(templates.productInquiry, {
      storeName: config.storeName || 'Luxe Moon Nepal',
      productName: product.name,
      productUrl: window.location.href,
    });
    window.open(buildWhatsAppUrl(config.whatsappNumber, text), '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <div className="flex items-center bg-white border border-stone-200 rounded-xl p-1">
          <button 
            className="w-10 h-10 flex items-center justify-center text-stone-500 hover:text-amber-700" 
            onClick={() => setQty(Math.max(1, qty - 1))}
          >
            <Minus className="w-4 h-4" />
          </button>
          <span className="w-10 text-center font-bold text-lg">{qty}</span>
          <button 
            className="w-10 h-10 flex items-center justify-center text-stone-500 hover:text-amber-700" 
            onClick={() => setQty(Math.min(product.stock, qty + 1))}
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
        <button 
          className="flex-1 py-4 text-lg bg-gradient-to-r from-[#5C3A21] to-[#C7782A] text-white shadow-lg rounded-2xl font-bold disabled:opacity-50" 
          onClick={() => addToCart(product, qty)}
          disabled={product.stock <= 0}
        >
          {product.stock > 0 ? 'ADD TO CART' : 'OUT OF STOCK'}
        </button>
      </div>

      {product.stock > 0 && config.whatsappOrderEnabled !== false && (
        <button
          type="button"
          onClick={() => setWaOpen(true)}
          className="w-full py-3.5 px-6 bg-[#25D366] hover:bg-[#1ebe5d] text-white font-bold rounded-2xl flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20 transition-all"
        >
          <MessageCircle className="w-5 h-5" /> ORDER INSTANTLY ON WHATSAPP
        </button>
      )}
      
      <div className="flex flex-col sm:flex-row gap-3 mt-1">
        <button 
          onClick={handleWhatsAppShare} 
          className="flex-1 flex items-center justify-center gap-2 px-6 py-3 border-2 border-emerald-500 text-emerald-700 rounded-2xl hover:bg-emerald-50 font-bold text-sm"
        >
          <MessageCircle className="w-4 h-4" /> Ask on WhatsApp
        </button>
        <button 
          onClick={handleCopy}
          className={`flex-1 flex items-center justify-center gap-2 px-6 py-3 border-2 rounded-2xl font-bold text-sm transition-colors ${copied ? 'bg-stone-800 text-white border-stone-800' : 'border-amber-600 text-amber-700'}`}
        >
          {copied ? <Check className="w-4 h-4" /> : <LinkIcon className="w-4 h-4" />}
          {copied ? 'Link Copied!' : 'Copy Link'}
        </button>
      </div>

      <WhatsAppQuickOrderModal
        isOpen={waOpen}
        onClose={() => setWaOpen(false)}
        items={[{
          id: product.id,
          name: product.name,
          priceInside: product.priceInside,
          priceOutside: product.priceOutside,
          quantity: qty,
          image: product.images?.[0],
        }]}
      />
    </div>
  );
};