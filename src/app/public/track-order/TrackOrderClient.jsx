"use client";

import { useState } from "react";
import Section from "../../../components/Section";
import Button from "../../../components/Button";

export default function TrackOrderClient() {
  const [phone, setPhone] = useState('');
  const [reference, setReference] = useState("");
  const [order, setOrder] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setOrder(null);

    if (!reference.trim() || !phone.trim()) {
      setError("Please enter your reference and phone number.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/orders/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference: reference.trim(), phone: phone.trim() }),
      });
      const data = await res.json();

      if (data.success) {
        setOrder(data.data.order);
      } else {
        setError(data.error || "Unable to find this order.");
      }
    } catch (err) {
      setError("Unable to fetch order status. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Section>
      <div className="mx-auto max-w-2xl space-y-6 rounded-2xl bg-white p-6 shadow-sm">
        <div className="space-y-2 text-center">
          <h1 className="text-3xl font-semibold">Track your order</h1>
          <p className="text-textdark/70">
            Enter your reference and the phone number used for the order. For staff-assisted orders or orders without a phone, contact the restaurant.
          </p>
        </div>

        <form className="space-y-4" onSubmit={onSubmit}>
          <div className="space-y-2">
            <label className="text-sm font-semibold text-neutral-800">
              Reference number
            </label>
            <input
              className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm focus:border-primary focus:outline-none"
              placeholder="e.g. c123abc456"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              required
            />
          </div>
          <label className="block space-y-2 text-sm font-semibold">
            Phone number used for the order
            <input
              className="block w-full rounded-lg border border-neutral-200 px-3 py-2 font-normal"
              type="tel" required minLength={4} maxLength={60}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </label>
          <Button type="submit" disabled={loading} className="w-full justify-center">
            {loading ? "Checking status..." : "Track Order"}
          </Button>
        </form>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {order && (
          <div className="space-y-3 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
            <div className="flex items-center justify-between">
              <span className="font-semibold">Reference</span>
              <span className="font-mono">{order.reference}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-semibold">Status</span>
              <span className="uppercase">{order.status}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-semibold">Order Type</span>
              <span>{order.deliveryType}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-semibold">Placed At</span>
              <span>
                {order.createdAt
                  ? new Date(order.createdAt).toLocaleString()
                  : "--"}
              </span>
            </div>
          </div>
        )}
      </div>
    </Section>
  );
}