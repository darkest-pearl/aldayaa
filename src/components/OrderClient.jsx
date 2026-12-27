"use client";
import {taxResponse} from '../lib/confirm-tax';
import {submission} from '../lib/submission';
import {Copy,useLanguage} from './Language';
import {translate,localAmount} from '../lib/locale';

import { useEffect, useMemo, useRef, useState } from "react"
import Assistant from './Assistant';
import Button from "./Button";
import MenuItemImage from "./MenuItemImage";

import { orderAmount,formatAmount as englishAmount } from '../lib/money';

export default function OrderClient({ currency, assistant=false,
  categories,
  table = null,
  restaurantSlug = null,
  enableReadyNotification = true,
  showOrderSupportActions = true,
}) {
  const lang=useLanguage();
  const tr=text=>translate(lang,text);
  const formatAmount=(amount,code)=>lang==='ar'?localAmount(lang,amount,code):englishAmount(amount,code);
  const isTableOrder = Boolean(table?.slug && table?.tableToken);
  const isTenantOrderSupport = Boolean(restaurantSlug);
  const defaultDeliveryType = isTableOrder ? "PICKUP" : "DELIVERY";
  const createEmptyForm = () => ({
    name: "",
    phone: "",
    deliveryType: defaultDeliveryType,
    address: "",
    notes: "",
    notifyWhenReady: false,
  });
  const [cart, setCart] = useState([]);
  const [form, setForm] = useState(createEmptyForm);

  const [loading, setLoading] = useState(false);
  const [showDialog, setShowDialog] = useState(false);
  const [reference, setReference] = useState("");
  const [showTrackModal, setShowTrackModal] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [trackRef, setTrackRef] = useState("");
  const [trackPhone, setTrackPhone] = useState("");
  const [cancelRef, setCancelRef] = useState("");
  const [cancelPhone, setCancelPhone] = useState("");
  const [trackResult, setTrackResult] = useState(null);
  const [trackError, setTrackError] = useState("");
  const [trackLoading, setTrackLoading] = useState(false);
  const [cancelResult, setCancelResult] = useState(null);
  const [cancelError, setCancelError] = useState("");
  const [cancelLoading, setCancelLoading] = useState(false);
  const [cartPulse, setCartPulse] = useState(false);

  const cartRef = useRef(null);

  useEffect(() => {
    if (!cartPulse) return;

    const timer = setTimeout(() => setCartPulse(false), 220);
    return () => clearTimeout(timer);
  }, [cartPulse]);

  // CART LOGIC
  const addToCart = (item) => {
    setCart((prev) => {
      const existing = prev.find((x) => x.id === item.id);
      if (existing) {
        return prev.map((x) =>
          x.id === item.id ? { ...x, quantity: x.quantity + 1 } : x
        );
      }
      return [...prev, { ...item, quantity: 1 }];
    });

    setCartPulse(true);
  };

  const updateQty = (id, qty) => {
    setCart((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, quantity: Math.max(1, qty) } : item
      )
    );
  };

  const removeItem = (id) =>
    setCart((prev) => prev.filter((x) => x.id !== id));

  const total = useMemo(
    () => {try{return orderAmount(cart,currency)}catch{return null}},
    [cart,currency]
  );

  const handleScrollToCart = () => {
    if (cartRef.current) {
      cartRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  // SUBMIT ORDER

  const submitOrder = async (e) => {
    e.preventDefault();
    if (cart.length === 0) return;
    if(total===null){alert(tr('Check the details and try again.'));return;}

    setLoading(true);

    try {
      const signature=JSON.stringify([cart,form,restaurantSlug,table?.slug]);
      const intent=await submission('order',signature);const submissionKey=intent.key;
      const data = await taxResponse(acceptedTax=>fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,acceptedTax,
          submissionKey,locale:document.documentElement.lang==='ar'?'ar':'en',
          ...(restaurantSlug ? { restaurantSlug } : {}),
          ...(isTableOrder ? { tableSlug: table.slug, tableToken: table.tableToken } : {}),
          items: cart.map((item) => ({ id: item.id, quantity: item.quantity, preparationNotes:item.preparationNotes||undefined })),
          paidOnline: false,
        }),
      }));
      setLoading(false);

      if (!data?.success) {
        alert(tr("Unable to place order. Please try again."));
        return;
      }

      intent.done();
      // assign reference number from backend
      const ref = data.data?.reference;
      setReference(ref || "(missing reference)");
      setShowDialog(true);

      // Reset cart + form
      setCart([]);
      setForm(createEmptyForm());
    } catch (err) {
      setLoading(false);
      alert(tr("Order failed. Check your connection."));
    }
  };

  const formatDateTime = (value) => {
    if (!value) return "-";
    const date = new Date(value);
    return date.toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    });
  };

  const handleTrack = async (e) => {
    e.preventDefault();
    setTrackError("");
    setTrackResult(null);

    const trimmed = trackRef.trim();
    if (trimmed.length < 3) {
      setTrackError("Please enter a valid reference number.");
      return;
    }
    if (trackPhone.trim().length < 4) {
      setTrackError("Please enter the phone number used for this order.");
      return;
    }

    setTrackLoading(true);
    try {
      const res = await fetch(isTenantOrderSupport ? "/api/orders/tenant-track" : "/api/orders/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantSlug, reference: trimmed, phone: trackPhone.trim() }),
      });
      const data = await res.json();
      if (!data?.success) {
        setTrackError(data?.error || "Unable to find order.");
        setTrackLoading(false);
        return;
      }

      setTrackResult(data.data?.order || null);
    } catch (err) {
      setTrackError("Unable to reach the server. Please try again.");
    } finally {
      setTrackLoading(false);
    }
  };

  const handleCancel = async (e) => {
    e.preventDefault();
    setCancelError("");
    setCancelResult(null);

    const trimmed = cancelRef.trim();
    if (trimmed.length < 3) {
      setCancelError("Please enter a valid reference number.");
      return;
    }
    if (cancelPhone.trim().length < 4) {
      setCancelError("Please enter the phone number used for this order.");
      return;
    }

    setCancelLoading(true);
    try {
      const res = await fetch(isTenantOrderSupport ? "/api/orders/tenant-cancel" : "/api/orders/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantSlug, reference: trimmed, phone: cancelPhone.trim() }),
      });
      const data = await res.json();

      if (!data?.success) {
        setCancelError(data?.error || "Unable to cancel order.");
        setCancelLoading(false);
        return;
      }

      setCancelResult(data.data || { cancelled: true });
    } catch (err) {
      setCancelError("Unable to reach the server. Please try again.");
    } finally {
      setCancelLoading(false);
    }
  };

  return (
    <>
      <div className="flex flex-col gap-4 md:gap-6 lg:gap-8">
        {showOrderSupportActions && (
        <div className="space-y-1 text-xs text-neutral-600">
          <p>
            <Copy>Need to track your order?</Copy>{" "}
            <button
              type="button"
              onClick={() => {
                setShowTrackModal(true);
                setTrackResult(null);
                setTrackError("");
              }}
              className="font-semibold text-secondary underline decoration-neutral-300 decoration-2 underline-offset-4 transition-colors hover:text-primary"
            >
              <Copy>Track here</Copy>
            </button>
          </p>
          
        </div>
        )}
        {assistant&&<Assistant key={restaurantSlug} slug={restaurantSlug} currency={currency} onAdd={line=>{
          setCart(prev=>prev.some(x=>x.id===line.id)?prev.map(x=>x.id===line.id?{...line,quantity:Math.min(99,x.quantity+line.quantity),preparationNotes:line.preparationNotes||x.preparationNotes}:x):[...prev,line])
          setCartPulse(true)
        }}/>}
        <div className="grid gap-5 md:gap-6 md:grid-cols-2 md:items-start lg:grid-cols-[2fr,1fr]">
          {/* LEFT: MENU */}
          <div className="space-y-5 md:space-y-6">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="section-bg p-4 sm:p-6 rounded-2xl"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-lg md:text-xl mb-1 text-secondary">
                      {cat.name}
                    </h3>
                    <p className="text-sm text-neutral-700 mb-2 md:mb-3 leading-relaxed">
                      {cat.description}
                    </p>
                  </div>
                <span className="hidden text-xs rounded-full bg-primary/15 text-secondary px-3 py-1 sm:inline-flex items-center">
                    {cat.items.length} items
                  </span>
                </div>

                <div className="space-y-3">
                  {cat.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-col gap-3 rounded-[14px] border border-neutral-200/70 bg-white/95 p-3 shadow-soft sm:flex-row sm:items-start sm:justify-between"
                    >
                      <MenuItemImage
                        src={item.imageUrl}
                        alt={item.name}
                        className="h-32 w-full sm:h-24 sm:w-24 sm:shrink-0"
                      />
                      <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                        <div className="space-y-1">
                          <p className="font-semibold text-secondary">{item.name}</p>
                          <p className="text-sm text-neutral-700 leading-relaxed">
                            {item.description}
                          </p>
                        </div>

                        <div className="flex items-end justify-between gap-3 sm:flex-col sm:items-end">
                          <p className="shrink-0 whitespace-nowrap font-semibold text-secondary">
                            <bdi>{formatAmount(item.price, currency)}</bdi>
                          </p>

                          <Button
                            className="mt-auto text-sm px-4 py-2 min-h-[44px] flex-1 sm:flex-none sm:w-auto shadow-soft hover:-translate-y-1 hover:shadow-lifted"
                            onClick={() => addToCart(item)}
                          >
                            <Copy>Add to cart</Copy>
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* RIGHT: CART + CHECKOUT FORM */}
          <div
            ref={cartRef}
            className={`section-bg p-4 sm:p-6 space-y-4 rounded-2xl md:sticky md:top-4 transition-all duration-200 ${
              cartPulse ? "ring-2 ring-primary/30" : ""
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-semibold text-lg md:text-xl text-secondary"><Copy>Your Cart</Copy></h3>
              <span
                className={`rounded-full bg-primary/15 text-secondary px-3 py-1 text-sm font-medium transition ${
                  cartPulse ? 'animate-pulse' : ''
                }`}
              >
                {lang==='ar'?cart.length.toLocaleString('ar-AE')+' عناصر':cart.length+(cart.length===1?' item':' items')}
              </span>
            </div>
            {isTableOrder && (
              <div className="rounded-2xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm text-secondary shadow-soft">
                <p className="font-semibold"><Copy>Ordering for</Copy> {table.label}</p>
                <p className="mt-1 text-xs leading-relaxed text-neutral-700">
                  Staff will receive this table order with your table number. No delivery address is needed.
                </p>
              </div>
            )}

            {cart.length === 0 ? (
              <p className="text-sm text-neutral-600"><Copy>No items yet.</Copy></p>
            ) : (
              <div className="space-y-3">
                {cart.map((item) => (
                  <div key={item.id} className="rounded-xl border border-neutral-200/80 p-3 bg-white/95 shadow-sm">
                    <div className="flex justify-between gap-3">
                      <p className="font-semibold text-secondary">{item.name}</p>
                      <button
                        className="text-xs text-red-600 hover:text-red-700 focus-visible:outline-none focus-visible:underline"
                        onClick={() => removeItem(item.id)}
                      >
                        <Copy>Remove</Copy>
                      </button>
                    </div>

                    {assistant&&<input className="my-2 w-full rounded-lg border p-2" maxLength={240} placeholder={lang==='ar'?'ملاحظات التحضير':'Preparation notes'} value={item.preparationNotes||''} onChange={e=>setCart(prev=>prev.map(x=>x.id===item.id?{...x,preparationNotes:e.target.value}:x))}/>}
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <button
                          className="h-9 w-9 rounded-full border border-neutral-200 bg-white text-lg font-semibold shadow-sm transition-transform duration-150 hover:-translate-y-0.5 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                          onClick={() => updateQty(item.id, item.quantity - 1)}
                        >
                          -
                        </button>

                        <span className="px-2 text-sm font-medium">{item.quantity}</span>

                        <button
                          className="h-9 w-9 rounded-full border border-neutral-200 bg-white text-lg font-semibold shadow-sm transition-transform duration-150 hover:-translate-y-0.5 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                          onClick={() => updateQty(item.id, item.quantity + 1)}
                        >
                          +
                        </button>
                      </div>

                      <p className="font-semibold text-secondary">
                        {formatAmount((item.price * item.quantity), currency)}
                      </p>
                    </div>
                  </div>
              ))}

               <div className="flex justify-between font-semibold text-lg text-secondary">
                <span><Copy>Total</Copy></span>
                <span>{formatAmount(total, currency)}</span>
              </div>
              </div>
            )}

            {/* CUSTOMER FORM */}
            <form className="grid gap-3" onSubmit={submitOrder}>
              <input
                className="rounded-xl border border-neutral-200/80 px-3.5 py-3 bg-white shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                placeholder={tr('Full name')}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />

              <input
                className="rounded-xl border border-neutral-200/80 px-3.5 py-3 bg-white shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                placeholder={tr('Phone number')}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                required
              />

              {/* delivery / pickup */}
              {!isTableOrder && (
              <div className="flex gap-3 text-sm font-semibold">
                <label
                  className={`flex-1 text-center border rounded-full py-3 cursor-pointer transition shadow-soft ${
                    form.deliveryType === "DELIVERY"
                      ? "border-transparent bg-primary text-secondary shadow-lifted"
                      : "bg-white/90 border-neutral-200 text-neutral-700 hover:border-neutral-300"
                  }`}
                >
                  <input
                    type="radio"
                    name="delivery"
                    className="hidden"
                    checked={form.deliveryType === "DELIVERY"}
                    onChange={() =>
                      setForm({
                        ...form,
                        deliveryType: "DELIVERY",
                        notifyWhenReady: false, // reset
                      })
                    }
                  />
                  Delivery
                </label>

                <label
                  className={`flex-1 text-center border rounded-full py-3 cursor-pointer transition shadow-soft ${
                    form.deliveryType === "PICKUP"
                      ? "border-transparent bg-primary text-secondary shadow-lifted"
                      : "bg-white/90 border-neutral-200 text-neutral-700 hover:border-neutral-300"
                  }`}
                >
                  <input
                    type="radio"
                    name="delivery"
                    className="hidden"
                    checked={form.deliveryType === "PICKUP"}
                    onChange={() =>
                      setForm({
                        ...form,
                        deliveryType: "PICKUP",
                      })
                    }
                  />
                  Pickup
                </label>
              </div>
              )}

              {isTableOrder && (
                <div className="rounded-xl border border-primary/30 bg-white/95 p-3 text-sm text-neutral-700 shadow-sm">
                  <p className="font-semibold text-secondary">Table order checkout</p>
                  <p className="mt-1 text-xs leading-relaxed">
                    Staff will receive this table order from {table.label}. No delivery address is needed.
                  </p>
                </div>
              )}

            {/* DELIVERY address */}
              {!isTableOrder && form.deliveryType === "DELIVERY" && (
                <input
                  className="rounded-xl border border-neutral-200/80 px-3.5 py-3 bg-white shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                  placeholder={tr('Delivery address')}
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  required
                />
              )}

              {/* PICKUP WhatsApp checkbox */}
              {!isTableOrder && enableReadyNotification && form.deliveryType === "PICKUP" && (
                <div className="rounded-xl border border-neutral-200/80 p-3 space-y-2 bg-white/90 shadow-sm">
                  <label className="flex items-center gap-2 text-sm font-semibold text-secondary">
                    <input
                      type="checkbox"
                      checked={form.notifyWhenReady}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          notifyWhenReady: e.target.checked,
                        })
                      }
                    />
                    {tr("Simulate order notifications")}
                  </label>

                  <p className="text-xs text-neutral-600">
                    {tr("No messages will be sent.")}
                  </p>

                </div>
              )}

              <textarea
                className="rounded-xl border border-neutral-200/80 px-3.5 py-3 bg-white shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                rows="3"
                placeholder={tr('Order notes')}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />

              <Button
                type="submit"
                disabled={loading}
                className="w-full justify-center min-h-[44px] text-base font-semibold focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary/60"
              >
                {loading ? "Placing order..." : isTableOrder ? tr("Send table order") : tr("Checkout")}
              </Button>
            </form>
            {showOrderSupportActions && (
            <div className="space-y-1 text-xs text-neutral-600">
            <p>
            Want to cancel your order?{" "}
              <button
                type="button"
                onClick={() => {
                  setShowCancelModal(true);
                  setCancelResult(null);
                  setCancelError("");
                }}
                className="font-semibold text-secondary underline decoration-neutral-300 decoration-2 underline-offset-4 transition-colors hover:text-primary"
              >
              Cancel here
              </button>
            </p>
            </div>
            )}
          </div>
        </div>
      </div>

      {/* Floating cart summary for mobile */}
      {cart.length > 0 && (
        <div className="md:hidden fixed inset-x-4 bottom-4 z-40">
          <div
            className={`flex items-center gap-3 rounded-2xl border border-neutral-200/80 bg-beige/95 px-4 py-3 shadow-lifted backdrop-blur ${
              cartPulse ? "animate-pulse" : ""
            }`}
          >
            <div className="flex flex-1 items-center gap-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-primary/15 text-secondary font-semibold shadow-soft">
                {cart.reduce((sum, item) => sum + item.quantity, 0)}
              </span>
              <div>
                <p className="text-sm font-semibold text-secondary">Cart total</p>
                <p className="text-base font-bold text-secondary">
                  {formatAmount(total, currency)}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleScrollToCart}
              className="rounded-full bg-primary px-4 py-2 text-secondary text-sm font-semibold shadow-soft transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-lifted active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              View cart
            </button>
          </div>
        </div>
      )}

      {/* POPUP DIALOG */}
      <div
        className={`fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm transition-opacity duration-200 ${
          showDialog ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
        onClick={() => showDialog && setShowDialog(false)}
      >
        <div
          className={`bg-white/20 backdrop-blur-xl border border-white/30 rounded-2xl p-6 shadow-2xl max-w-sm w-full mx-4 transform transition-all duration-200 text-white ${
            showDialog ? "opacity-100 scale-100" : "opacity-0 scale-95"
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          <h2 className="text-xl font-bold mb-3"><Copy>Order Placed!</Copy></h2>

          <p className="text-sm mb-3 text-white/90">Your reference number:</p>

        <div className="flex items-center justify-between bg-white/10 px-3 py-2 rounded-lg border border-white/20">
        <span className="font-mono">{reference}</span>

            <button
              onClick={() => navigator.clipboard.writeText(reference)}
              className="text-sm font-semibold text-yellow-200 hover:text-yellow-300"
            >
              Copy
            </button>
          </div>

           <p className="text-xs text-white/70 mt-2">
            Keep this number safe — you will need it and your phone number to track your order.
          </p>

          <button
            onClick={() => setShowDialog(false)}
            className="w-full mt-4 py-2 rounded-lg bg-white/30 text-white backdrop-blur-lg font-semibold hover:bg-white/40 transition"
          >
            <Copy>Close</Copy>
          </button>
        </div>
      </div>
      {/* TRACK ORDER MODAL */}
      <div
        className={`fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm transition-opacity duration-200 ${
          showTrackModal ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
        onClick={() => {
          if (!showTrackModal) return;
          setShowTrackModal(false);
          setTrackResult(null);
          setTrackError("");
        }}
      >
        <div
          className={`bg-white/20 backdrop-blur-xl border border-white/30 rounded-2xl p-6 shadow-2xl max-w-sm w-full mx-4 transform transition-all duration-200 text-white ${
            showTrackModal ? "opacity-100 scale-100" : "opacity-0 scale-95"
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between mb-4">
            <div>
              <p className="text-xs uppercase tracking-wide text-white/70">Support</p>
              <h2 className="text-xl font-bold"><Copy>Track Your Order</Copy></h2>
            </div>
            <button
              className="text-white/70 hover:text-white"
              onClick={() => {
                setShowTrackModal(false);
                setTrackResult(null);
                setTrackError("");
              }}
            >
              ×
            </button>
          </div>

            <p className="mb-3 text-sm text-white/80">
            Enter your reference number and phone number to check the latest status.
          </p>

          <form className="space-y-3 text-sm" onSubmit={handleTrack}>
            <input
              className="w-full rounded-lg border border-neutral-200/80 bg-white/90 px-3 py-3 text-neutral-900 placeholder:text-neutral-500 shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              placeholder={tr('Enter reference number')}
              value={trackRef}
              onChange={(e) => setTrackRef(e.target.value)}
            />
            <input
              className="w-full rounded-lg border border-neutral-200/80 bg-white/90 px-3 py-3 text-neutral-900 placeholder:text-neutral-500 shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              type="tel" required minLength={4} maxLength={60}
              placeholder={tr('Phone number used for the order')}
              value={trackPhone}
              onChange={(e) => setTrackPhone(e.target.value)}
            />

            {trackError&&<p role="alert">{lang==='ar'?tr('Check the details and try again.'):trackError}</p>}
            {trackResult && (
              <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/90 p-3 space-y-2 text-sm text-emerald-900 shadow-sm">
                <div className="flex items-center justify-between">
                  <p className="text-sm"><Copy>Status</Copy></p>
                  <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-emerald-800">
                    {trackResult.status}
                  </span>
                </div>
                {trackResult.deliveryType && (
                  <div className="flex items-center justify-between text-sm">
                    <span><Copy>Type</Copy></span>
                    <span className="font-semibold">{trackResult.deliveryType}</span>
                  </div>
              )}
                {trackResult.tableLabel && (
                  <div className="flex items-center justify-between text-sm">
                    <span><Copy>Table</Copy></span>
                    <span className="font-semibold">{trackResult.tableLabel}</span>
                  </div>
                )}

                <div className="flex items-center justify-between text-sm">
                  <span><Copy>Placed on</Copy></span>
                  <span className="font-semibold">{formatDateTime(trackResult.createdAt)}</span>
                </div>
              </div>
            )}

            <Button
              type="submit"
              disabled={trackLoading}
              className="w-full justify-center shadow-md focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary/60"
            >
              {trackLoading ? "Checking..." : tr("Check Status")}
            </Button>
          </form>
        </div>
      </div>

      {/* CANCEL ORDER MODAL */}
      <div
        className={`fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm transition-opacity duration-200 ${
          showCancelModal ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
        onClick={() => {
          if (!showCancelModal) return;
          setShowCancelModal(false);
          setCancelResult(null);
          setCancelError("");
        }}
      >
        <div
          className={`bg-white/20 backdrop-blur-xl border border-white/30 rounded-2xl p-6 shadow-2xl max-w-sm w-full mx-4 transform transition-all duration-200 text-white ${
            showCancelModal ? "opacity-100 scale-100" : "opacity-0 scale-95"
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between mb-4">
            <div>
              <p className="text-xs uppercase tracking-wide text-white/70">Support</p>
              <h2 className="text-xl font-bold"><Copy>Cancel Your Order</Copy></h2>
            </div>
            <button
              className="text-white/70 hover:text-white"
              onClick={() => {
                setShowCancelModal(false);
                setCancelResult(null);
                setCancelError("");
              }}
            >
              ×
            </button>
          </div>

          <p className="mb-3 text-sm text-white/80">
            Enter your reference number and phone number below to request a cancellation.
          </p>

          <form className="space-y-3 text-sm" onSubmit={handleCancel}>
            <input
              className="w-full rounded-lg border border-neutral-200/80 bg-white/90 px-3 py-3 text-neutral-900 placeholder:text-neutral-500 shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              placeholder={tr('Enter reference number')}
              value={cancelRef}
              onChange={(e) => setCancelRef(e.target.value)}
            />
            <input
              className="w-full rounded-lg border border-neutral-200/80 bg-white/90 px-3 py-3 text-neutral-900 placeholder:text-neutral-500 shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              type="tel" required minLength={4} maxLength={60}
              placeholder={tr('Phone number used for the order')}
              value={cancelPhone}
              onChange={(e) => setCancelPhone(e.target.value)}
            />

            {cancelError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 shadow-sm">
                {lang==='ar'?tr('Check the details and try again.'):cancelError}
              </div>
            )}

            {cancelResult && (
              <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/90 p-3 space-y-2 text-sm text-emerald-900 shadow-sm">
                <p className="font-semibold">Order cancelled successfully.</p>
                {cancelResult?.fee && (
                  <p className="text-emerald-800">Cancellation fee: {formatAmount(cancelResult.fee, currency)}</p>
                )}
              </div>
            )}

            <Button
              type="submit"
              disabled={cancelLoading}
              className="w-full justify-center shadow-md focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary/60"
            >
              {cancelLoading ? "Cancelling..." : tr("Cancel Order")}
            </Button>
          </form>
        </div>
      </div>
    </>
  );
}
