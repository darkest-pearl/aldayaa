"use client";
import {Copy,useLanguage} from './Language';
import {translate} from '../lib/locale';

import { useState } from "react";
import Button from "./Button";
import { strings } from "../lib/strings";

export default function ReservationForm({
  restaurantSlug = null,
  restaurantName = "Demo Restaurant",
  whatsappNumber = strings.whatsapp,
  whatsappLink = strings.whatsappLink,
  showCancellation = true,
}) {
  const lang=useLanguage();
  const tr=text=>translate(lang,text);
  const isTenantReservationSupport = Boolean(restaurantSlug && restaurantSlug !== "demo-restaurant");
  const supportActionsEnabled = showCancellation || isTenantReservationSupport;
  const [form, setForm] = useState({
    name: "",
    phone: "",
    email: "",
    date: "",
    time: "",
    guests: 2,
    specialRequests: "",consent:false,
  });

  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(false);
  const [reservationReference, setReservationReference] = useState(null);
  const [showTrackModal, setShowTrackModal] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [trackForm, setTrackForm] = useState({ reference: "", phone: "" });
  const [trackStatus, setTrackStatus] = useState(null);
  const [trackResult, setTrackResult] = useState(null);
  const [trackLoading, setTrackLoading] = useState(false);
  const [cancelForm, setCancelForm] = useState({ reference: "", phone: "" });
  const [cancelStatus, setCancelStatus] = useState(null);
  const [cancelLoading, setCancelLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();

    if (!form.name || !form.phone || !form.date || !form.time) {
      setStatus({
        type: "error",
        message: "Please fill required fields.",
      });
      return;
    }

    setLoading(true);

    const payload = restaurantSlug ? { ...form, restaurantSlug } : form;
    const res = await fetch("/api/reservations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({...payload,locale:document.documentElement.lang==='ar'?'ar':'en'}),
    });

    const data = await res.json();
    setLoading(false);

    if (data.success) {
      const reference = data.data?.reference || data.data?.reservation?.reference;
      setReservationReference(reference || null);

      setStatus({
        type: "success",
        message:
          reference
            ? `Reservation received! Your reference is ${reference}. We will confirm shortly.`
            : "Reservation received! We will confirm shortly.",
      });

      setForm({
        name: "",
        phone: "",
        email: "",
        date: "",
        time: "",
        guests: 2,
        specialRequests: "",consent:false,
      });
    } else {
      setStatus({
        type: "error",
        message: data.error || "Something went wrong",
      });
    }
  };

  const submitLookup = async (e) => {
    e.preventDefault();
    setTrackStatus(null);
    setTrackResult(null);

    if (!trackForm.reference.trim() || !trackForm.phone.trim()) {
      setTrackStatus({
        type: "error",
        message: "Please enter your reservation reference and phone number.",
      });
      return;
    }

    setTrackLoading(true);
    try {
      const res = await fetch("/api/reservations/tenant-track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurantSlug, reference: trackForm.reference.trim(), phone: trackForm.phone.trim(),
        }),
      });
      const data = await res.json();
      if (data.success) {
        setTrackResult(data.data?.reservation || null);
        setTrackStatus({
          type: "success",
          message: "Reservation found.",
        });
      } else {
        setTrackStatus({
          type: "error",
          message: data.error || "Unable to look up reservation.",
        });
      }
    } catch (error) {
      setTrackStatus({
        type: "error",
        message: "Unable to look up reservation.",
      });
    } finally {
      setTrackLoading(false);
    }
  };

  const submitCancellation = async (e) => {
    e.preventDefault();
    setCancelStatus(null);
    if (!cancelForm.reference.trim() || !cancelForm.phone.trim()) {
      setCancelStatus({
        type: "error",
        message: "Please enter your reservation reference and phone number.",
      });
      return;
    }

    setCancelLoading(true);
    try {
      const res = await fetch(isTenantReservationSupport ? "/api/reservations/tenant-cancel" : "/api/reservations/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isTenantReservationSupport
            ? { restaurantSlug, reference: cancelForm.reference.trim(), phone: cancelForm.phone.trim() }
            : {
                reference: cancelForm.reference.trim(),
                phone: cancelForm.phone.trim(),
              }
        ),
      });
      const data = await res.json();
      if (data.success) {
        setCancelStatus({
          type: "success",
          message: "Your reservation has been cancelled.",
        });
      } else {
        setCancelStatus({
          type: "error",
          message: data.error || "Unable to cancel reservation.",
        });
      }
    } catch (error) {
      setCancelStatus({
        type: "error",
        message: "Unable to cancel reservation.",
      });
    } finally {
      setCancelLoading(false);
    }
  };

  const copyReference = async () => {
    if (!reservationReference) return;

    try {
      await navigator.clipboard.writeText(reservationReference);
      alert("Reference copied to clipboard");
    } catch (err) {
      console.error("Clipboard copy failed", err);
      alert("Unable to copy reference");
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5 md:space-y-6">
      <div className="section-bg p-5 sm:p-6 lg:p-7">
        <h1 className="text-2xl md:text-3xl font-semibold mb-2 text-center text-secondary">
          <Copy>Reserve a Table</Copy>
        </h1>

        <p className="text-center text-neutral-600 mb-6 text-sm">
          <Copy>Reserve with</Copy> {restaurantName}. <Copy>Send your booking request below.</Copy>
        </p>
        <form className="grid gap-4" onSubmit={submit}>
          <div className="space-y-1">
            <label className="text-sm font-semibold text-secondary">
              <Copy>Full name</Copy>
            </label>
            <p className="text-xs text-neutral-600"><Copy>Required for booking confirmation.</Copy></p>
            <input
              className="bg-white"
              placeholder={tr('Enter your full name')}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </div>

          <div className="space-y-1">
            <label className="text-sm font-semibold text-secondary">
              <Copy>Phone number</Copy>
            </label>

            <input
              className="bg-white"
              placeholder={tr('Your phone number')}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              required
            />
          </div>

          <div className="space-y-1">
            <label className="text-sm font-semibold text-secondary"><Copy>Email</Copy></label>
            <p className="text-xs text-neutral-600"><Copy>Optional, for additional updates.</Copy></p>
            <input
              className="bg-white"
              placeholder="you@example.com"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-sm font-semibold text-secondary"><Copy>Date</Copy></label>
              <p className="text-xs text-neutral-600"><Copy>Choose your preferred day.</Copy></p>
              <input
                type="date"
                className="bg-white"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-sm font-semibold text-secondary"><Copy>Time</Copy></label>
              <p className="text-xs text-neutral-600"><Copy>Let us know when to expect you.</Copy></p>
              <input
                type="time"
                className="bg-white"
                value={form.time}
                onChange={(e) => setForm({ ...form, time: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-sm font-semibold text-secondary">
              <Copy>Number of guests</Copy>
            </label>
            <p className="text-xs text-textdark/70"><Copy>Tell us how many seats you need.</Copy></p>
            <input
              type="number"
              min="1"
              className="w-full border border-gray-200 rounded-lg px-3 py-2 bg-white/90 focus:ring-2 focus:ring-primary/30 focus:border-primary outline-none transition"
              value={form.guests}
              onChange={(e) =>
                setForm({ ...form, guests: Number(e.target.value) })
              }
              placeholder={tr('Guests')}
            />
          </div>

          <div className="space-y-1">
            <label className="text-sm font-medium text-textdark">
              <Copy>Special requests</Copy>
            </label>
             <p className="text-xs text-neutral-600"><Copy>Birthdays, allergies, seating preferences.</Copy></p>
            <textarea
              className="bg-white"
              rows="3"
              placeholder={tr('Anything we should know?')}
              value={form.specialRequests}
              onChange={(e) =>
                setForm({ ...form, specialRequests: e.target.value })
              }
            />
          </div>

          <label className="block py-2"><input type="checkbox" checked={form.consent} onChange={e=>setForm({...form,consent:e.target.checked})}/> {tr("Simulate booking notifications")} {tr("No messages will be sent.")}</label>
          <div className="flex flex-col sm:flex-row sm:justify-end">
            <Button
              type="submit"
              disabled={loading}
              className="w-full sm:w-auto justify-center"
            >
              {loading ? "Submitting..." : tr("Submit Reservation")}
            </Button>
          </div>
        </form>

        {status && (
          <div
            className={`mt-4 rounded-lg border px-4 py-3 text-sm ${
              status.type === "success"
                ? "border-green-100 bg-green-50 text-green-700"
                : "border-red-100 bg-red-50 text-red-600"
            }`}
          >
            <p>{lang==='ar'&&status.type==='error'?tr('Check the details and try again.'):tr(status.message)}</p>

            {status.type === "success" && reservationReference && (
              <div className="mt-2 flex items-center gap-2 font-mono">
                <span className="px-2 py-1 rounded bg-white border text-sm">
                  {reservationReference}
                </span>

                <button
                  type="button"
                  onClick={copyReference}
                  className="text-primary hover:text-primary/80 transition"
                  aria-label="Copy reservation reference"
                  title="Copy reference"
                >
                  📋
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="section-bg p-4 sm:p-5 text-center space-y-1">
        {whatsappLink&&<><p className="text-sm text-neutral-700"><Copy>Prefer WhatsApp? Message us directly.</Copy></p>
        <a
          href={whatsappLink}
          target="_blank"
          className="text-primary font-semibold"
        >
          WhatsApp {whatsappNumber}
        </a></>}
        <div className="space-y-1 text-xs text-neutral-500">
          {supportActionsEnabled ? (
            <>
              {isTenantReservationSupport && (
                <p>
                  <Copy>Need to look up a reservation?</Copy>{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setShowTrackModal(true);
                      setTrackStatus(null);
                      setTrackResult(null);
                    }}
                    className="underline-offset-4 hover:underline text-neutral-600 hover:text-primary transition-colors"
                  >
                    <Copy>Look up here</Copy>
                  </button>
                  .
                </p>
              )}
              <p>
                <Copy>Need to cancel a reservation?</Copy>{' '}
                <button
                  type="button"
                  onClick={() => {
                    setShowCancelModal(true);
                    setCancelStatus(null);
                  }}
                  className="underline-offset-4 hover:underline text-neutral-600 hover:text-primary transition-colors"
                >
                  <Copy>Click here</Copy>
                </button>
                .
              </p>
            </>
          ) : (
            'Cancellation support will be handled directly by the restaurant.'
          )}
        </div>
      </div>
      {isTenantReservationSupport && showTrackModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="relative w-full max-w-md rounded-2xl border border-neutral-200/80 bg-white/95 shadow-lifted p-6">
            <button
              type="button"
              onClick={() => setShowTrackModal(false)}
              className="absolute right-4 top-4 text-neutral-500 hover:text-secondary"
              aria-label="Close"
            >
              ×
            </button>
            <div className="space-y-1 mb-4">
              <h2 className="text-lg md:text-xl font-semibold text-secondary"><Copy>Look up your reservation</Copy></h2>
              <p className="text-sm text-neutral-600">
                Enter your reservation reference and phone number to view the current status.
              </p>
            </div>
            <form className="space-y-4" onSubmit={submitLookup}>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-secondary"><Copy>Reservation reference</Copy></label>
                <input
                  className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm bg-white focus:border-primary focus:outline-none"
                  placeholder="e.g. c123abc456"
                  value={trackForm.reference}
                  onChange={(e) =>
                    setTrackForm({ ...trackForm, reference: e.target.value })
                  }
                  required
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-secondary"><Copy>Phone number</Copy></label>
                <input
                  className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm bg-white focus:border-primary focus:outline-none"
                  placeholder={tr('Used for verification')}
                  value={trackForm.phone}
                  onChange={(e) =>
                    setTrackForm({ ...trackForm, phone: e.target.value })
                  }
                  required
                />
              </div>
              <div className="flex gap-3">
                <Button
                  type="submit"
                  disabled={trackLoading}
                  className="flex-1 justify-center"
                >
                  {trackLoading ? "Looking up..." : tr("Look Up Reservation")}
                </Button>
                <button
                  type="button"
                  onClick={() => setShowTrackModal(false)}
                  className="px-4 py-2 text-sm font-semibold text-neutral-600 hover:text-neutral-900"
                >
                  <Copy>Close</Copy>
                </button>
              </div>
            </form>
            {trackStatus && (
              <div
                className={`mt-4 rounded-lg border px-4 py-3 text-sm ${
                  trackStatus.type === "success"
                    ? "border-green-100 bg-green-50 text-green-700"
                    : "border-red-100 bg-red-50 text-red-700"
                }`}
              >
                {lang==='ar'&&trackStatus.type==='error'?tr('Check the details and try again.'):tr(trackStatus.message)}
              </div>
            )}
            {trackResult && (
              <div className="mt-3 rounded-lg border border-neutral-200 bg-white px-4 py-3 text-left text-sm text-neutral-700">
                <p className="font-semibold text-secondary">{trackResult.name || "Reservation"}</p>
                <p className="mt-1">Status: {trackResult.status}</p>
                <p>Date: {trackResult.date} at {trackResult.time}</p>
                <p>Party size: {trackResult.partySize}</p>
              </div>
            )}
          </div>
        </div>
      )}
      {supportActionsEnabled && showCancelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="relative w-full max-w-md rounded-2xl border border-neutral-200/80 bg-white/95 shadow-lifted p-6">
            <button
              type="button"
              onClick={() => setShowCancelModal(false)}
              className="absolute right-4 top-4 text-neutral-500 hover:text-secondary"
              aria-label="Close"
            >
              ×
            </button>
            <div className="space-y-1 mb-4">
              <h2 className="text-lg md:text-xl font-semibold text-secondary"><Copy>Cancel your reservation</Copy></h2>
              <p className="text-sm text-neutral-600">
                Enter your reservation reference and phone number below to request a cancellation.
              </p>
            </div>
            <form className="space-y-4" onSubmit={submitCancellation}>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-secondary"><Copy>Reservation reference</Copy></label>
                <input
                  className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm bg-white focus:border-primary focus:outline-none"
                  placeholder="e.g. c123abc456"
                  value={cancelForm.reference}
                  onChange={(e) =>
                    setCancelForm({ ...cancelForm, reference: e.target.value })
                  }
                  required
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-secondary"><Copy>Phone number</Copy></label>
                <input
                  className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm bg-white focus:border-primary focus:outline-none"
                  placeholder={tr('Used for verification')}
                  value={cancelForm.phone}
                  onChange={(e) =>
                    setCancelForm({ ...cancelForm, phone: e.target.value })
                  }
                  required
                />
              </div>
              <div className="flex gap-3">
                <Button
                  type="submit"
                  disabled={cancelLoading}
                  className="flex-1 justify-center"
                >
                  {cancelLoading ? "Cancelling..." : tr("Cancel Reservation")}
                </Button>
                <button
                  type="button"
                  onClick={() => setShowCancelModal(false)}
                  className="px-4 py-2 text-sm font-semibold text-neutral-600 hover:text-neutral-900"
                >
                  <Copy>Close</Copy>
                </button>
              </div>
            </form>
            {cancelStatus && (
              <div
                className={`mt-4 rounded-lg border px-4 py-3 text-sm ${
                  cancelStatus.type === "success"
                    ? "border-green-100 bg-green-50 text-green-700"
                    : "border-red-100 bg-red-50 text-red-700"
                }`}
              >
                {lang==='ar'&&cancelStatus.type==='error'?tr('Check the details and try again.'):tr(cancelStatus.message)}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
