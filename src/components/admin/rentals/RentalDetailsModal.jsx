"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Phone,
  Save,
  Trash2,
  BadgeCheck,
  Loader2,
  Pencil,
  Plus,
} from "lucide-react";
import { FaWhatsapp } from "react-icons/fa";
import { toast } from "sonner";
import RentalStatusBadge from "./RentalStatusBadge";
import {
  RENTAL_STATUSES_WITHOUT_EXTRA_CHARGES,
  RENTAL_STATUS_TRANSITIONS,
} from "@/constants/rentalStatus";
import { openRentalWhatsApp } from "@/lib/whatsappBookingMessage";
import {
  RENTAL_PAYMENT_METHODS,
  RENTAL_PAYMENT_TYPES,
} from "@/lib/rentalPayment";
import {
  DURATION_UNITS,
  getStandardDurationOptions,
  parsePricingKey,
} from "@/lib/rentalDuration";
import {
  getRentalBookingOriginalAmount,
  CUSTOM_DURATION_KEY,
  MAX_RENTAL_ITEMS,
  MAX_RENTAL_ITEM_PRICE,
  validateAgreedRentalPrice,
} from "@/lib/rentalItems";
import { validateRentalPickupTime } from "@/lib/rentalPickupTime";

const inputCls =
  "w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2.5 text-sm text-white outline-none focus:border-[#F5A623] transition";
const labelCls = "mb-1 block text-[11px] text-zinc-400 truncate";

export default function RentalDetailsModal({
  open,
  onClose,
  booking,
  onStatusChange,
  onDelete,
  onSave,
  onRecordPayment,
  onDeletePayment,
  onWhatsApp,
  onAddExtraCharge,
  onEditRentalProduct,
  onAddRentalProduct,
  onPickupTimeSave,
  actionLoading,
}) {
  const [paymentEdit, setPaymentEdit] = useState(null);
  const [paymentForm, setPaymentForm] = useState(() => ({
    amount: "",
    paymentType: "Advance",
    method: "UPI",
  }));
  const [extraChargeForm, setExtraChargeForm] = useState({
    extraHours: "",
    extraAmount: "",
    note: "",
  });
  const [extraChargeFormOpen, setExtraChargeFormOpen] = useState(false);
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);
  const [extraChargeSubmitting, setExtraChargeSubmitting] = useState(false);
  const [paymentToDelete, setPaymentToDelete] = useState(null);
  const [paymentDeleteSubmitting, setPaymentDeleteSubmitting] = useState(false);
  const [paymentDeleteError, setPaymentDeleteError] = useState("");
  const [rentalProducts, setRentalProducts] = useState([]);
  const [productPricingLoadedForBookingId, setProductPricingLoadedForBookingId] =
    useState(null);
  const [rentalItemForm, setRentalItemForm] = useState(null);
  const [rentalItemErrors, setRentalItemErrors] = useState({});
  const [rentalItemSubmitting, setRentalItemSubmitting] = useState(false);
  const [pickupTimeEditing, setPickupTimeEditing] = useState(false);
  const [pickupTimeValue, setPickupTimeValue] = useState("");
  const [pickupTimeError, setPickupTimeError] = useState("");
  const [pickupTimeSubmitting, setPickupTimeSubmitting] = useState(false);
  const paymentSubmitLock = useRef(false);
  const paymentSubmissionKey = useRef(null);
  const paymentDeleteLock = useRef(false);
  const paymentDeleteCancelRef = useRef(null);
  const paymentDeleteTriggerRef = useRef(null);
  const rentalItemSubmitLock = useRef(false);
  const rentalItemSubmissionKey = useRef(null);
  const pickupTimeSubmitLock = useRef(false);
  const [confirmSubmitting, setConfirmSubmitting] = useState(false);
  const availableStatusTransitions =
    RENTAL_STATUS_TRANSITIONS[booking?.status] || [];
  const productPricingLoading =
    open && booking?.id !== productPricingLoadedForBookingId;

  useEffect(() => {
    if (!open || !booking?.id) return;
    let active = true;

    fetch("/api/rental-products")
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.message || "Failed to load rental products.");
        }
        if (active) setRentalProducts(result.data || []);
      })
      .catch((error) => {
        console.error("[RENTAL_ITEM_PRODUCT_PRICING]", error);
        if (active) {
          setRentalProducts([]);
          toast.error("Failed to load configured rental duration prices.");
        }
      })
      .finally(() => {
        if (active) setProductPricingLoadedForBookingId(booking.id);
      });

    return () => {
      active = false;
    };
  }, [open, booking?.id]);

  useEffect(() => {
    if (!paymentToDelete) {
      paymentDeleteTriggerRef.current?.focus();
      return;
    }

    paymentDeleteCancelRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      if (!paymentDeleteLock.current) setPaymentToDelete(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [paymentToDelete]);

  if (!open || !booking) return null;

  const extraChargesUnavailable = RENTAL_STATUSES_WITHOUT_EXTRA_CHARGES.includes(
    booking.status,
  );
  const paymentManagementLocked = extraChargesUnavailable;
  const rewardDiscount = Number(booking.rewardDiscount || 0);
  const paymentBase = {
    totalRent: Number(
      booking.originalAmount ??
        Number(booking.totalAmount || 0) + rewardDiscount,
    ),
    otherDiscount: Number(booking.discount || 0),
  };
  const payment = {
    ...paymentBase,
    ...(paymentEdit?.bookingId === booking.id ? paymentEdit.values : {}),
  };
  const extraCharges = booking.extraCharges || [];
  const totalExtraCharges = Number(
    booking.paymentSummary?.totalExtraCharges ??
      extraCharges.reduce(
        (total, entry) => total + Number(entry.extraAmount || 0),
        0,
      ),
  );
  const finalRent = Math.max(
    payment.totalRent + totalExtraCharges - rewardDiscount - payment.otherDiscount,
    0,
  );
  const advanceExpected = Number(booking.advanceExpected || 0);
  const paymentHistory = booking.paymentHistory || [];
  const totalVerifiedPayments = Number(
    booking.paymentSummary?.totalVerifiedPayments ??
      paymentHistory
        .filter((entry) => entry.verified)
        .reduce((total, entry) => total + Number(entry.amount || 0), 0),
  );
  const advanceReceived = Number(
    booking.paymentSummary?.advanceReceived ?? booking.advanceAmount ?? 0,
  );
  const advanceVerified = booking.advanceVerified === true;
  const remainingAmount = Math.max(finalRent - totalVerifiedPayments, 0);
  const overpaidAmount = Number(
    booking.paymentSummary?.overpaidAmount ??
      Math.max(totalVerifiedPayments - finalRent, 0),
  );
  const canConfirm = booking.status === "Pending";
  const pickupTimeLocked = RENTAL_STATUSES_WITHOUT_EXTRA_CHARGES.includes(
    booking.status,
  );

  const handleWhatsApp = () => {
    if (onWhatsApp) {
      onWhatsApp(booking);
    } else {
      openRentalWhatsApp(booking);
    }
  };
  const handleCall = () => window.open(`tel:${booking.phone}`);
  const closeModal = () => {
    if (paymentDeleteLock.current || pickupTimeSubmitLock.current) return;
    setExtraChargeForm({ extraHours: "", extraAmount: "", note: "" });
    setExtraChargeFormOpen(false);
    setRentalItemForm(null);
    setPickupTimeEditing(false);
    setPickupTimeValue("");
    setPickupTimeError("");
    rentalItemSubmissionKey.current = null;
    setPaymentToDelete(null);
    onClose();
  };

  const requestPaymentDelete = (entry) => {
    if (paymentDeleteLock.current || actionLoading) return;
    paymentDeleteTriggerRef.current = document.activeElement;
    setPaymentDeleteError("");
    setPaymentToDelete(entry);
  };

  const confirmPaymentDelete = async () => {
    if (
      !paymentToDelete ||
      !onDeletePayment ||
      paymentDeleteLock.current ||
      paymentDeleteSubmitting
    ) {
      return;
    }

    paymentDeleteLock.current = true;
    setPaymentDeleteSubmitting(true);
    setPaymentDeleteError("");
    try {
      const result = await onDeletePayment(booking.id, paymentToDelete.id);
      if (!result?.success) {
        setPaymentDeleteError(
          result?.message || "Failed to delete payment record.",
        );
        return;
      }
      setPaymentToDelete(null);
    } catch (error) {
      setPaymentDeleteError(
        error.message || "Failed to delete payment record.",
      );
    } finally {
      paymentDeleteLock.current = false;
      setPaymentDeleteSubmitting(false);
    }
  };

  const closePaymentDelete = () => {
    if (paymentDeleteLock.current) return;
    setPaymentDeleteError("");
    setPaymentToDelete(null);
  };

  const handleStatusAction = async (status) => {
    if (!onStatusChange || actionLoading) return;
    if (status === "Confirmed") {
      await handleConfirmRental();
      return;
    }
    await onStatusChange(booking.id, status);
  };

  const handleConfirmRental = async () => {
    if (!onStatusChange || confirmSubmitting) return;
    setConfirmSubmitting(true);
    try {
      await onStatusChange(booking.id, "Confirmed");
    } finally {
      setConfirmSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!onDelete) return;
    await onDelete(booking.id);
    closeModal();
  };

  const startPickupTimeEdit = () => {
    if (pickupTimeLocked || pickupTimeSubmitting) return;
    setPickupTimeValue(booking.pickupTime || "");
    setPickupTimeError("");
    setPickupTimeEditing(true);
  };

  const cancelPickupTimeEdit = () => {
    if (pickupTimeSubmitting) return;
    setPickupTimeValue(booking.pickupTime || "");
    setPickupTimeError("");
    setPickupTimeEditing(false);
  };

  const savePickupTime = async () => {
    if (
      !onPickupTimeSave ||
      pickupTimeSubmitLock.current ||
      pickupTimeSubmitting
    ) {
      return;
    }

    const validation = validateRentalPickupTime(pickupTimeValue);
    if (!validation.ok) {
      setPickupTimeError(validation.message);
      return;
    }

    pickupTimeSubmitLock.current = true;
    setPickupTimeSubmitting(true);
    setPickupTimeError("");
    try {
      const success = await onPickupTimeSave(booking.id, {
        pickupTime: validation.value,
      });
      if (success) {
        setPickupTimeEditing(false);
        toast.success("Pickup time updated successfully.");
      }
    } finally {
      pickupTimeSubmitLock.current = false;
      setPickupTimeSubmitting(false);
    }
  };

  const handleSave = async () => {
    if (!onSave || paymentManagementLocked) return;

    const payload = {
      totalAmount: payment.totalRent,
      discount: payment.otherDiscount,
    };

    const success = await onSave(booking.id, payload);
    if (success) {
      toast.success("Payment details updated successfully");
    }
  };

  const handleAddExtraCharge = async () => {
    if (
      !onAddExtraCharge ||
      extraChargesUnavailable ||
      extraChargeSubmitting
    ) {
      return;
    }

    const extraHours = Number(extraChargeForm.extraHours);
    const extraAmount = Number(extraChargeForm.extraAmount);

    if (!Number.isFinite(extraHours) || extraHours <= 0) {
      toast.error("Extra hours must be a positive number.");
      return;
    }

    if (!Number.isFinite(extraAmount) || extraAmount <= 0) {
      toast.error("Extra amount must be a positive number.");
      return;
    }

    setExtraChargeSubmitting(true);
    try {
      const success = await onAddExtraCharge(booking.id, {
        extraHours,
        extraAmount,
        note: extraChargeForm.note.trim(),
      });
      if (success) {
        setExtraChargeForm({ extraHours: "", extraAmount: "", note: "" });
        setExtraChargeFormOpen(false);
      }
    } finally {
      setExtraChargeSubmitting(false);
    }
  };

  const cancelExtraCharge = () => {
    setExtraChargeForm({ extraHours: "", extraAmount: "", note: "" });
    setExtraChargeFormOpen(false);
  };

  const rentalProductsById = Object.fromEntries(
    rentalProducts.map((product) => [product.id, product]),
  );
  const getItemOptions = (productId) =>
    getStandardDurationOptions(rentalProductsById[productId]);
  const beginRentalItemEdit = (item) => {
    const hasCustomDuration =
      item.isCustomDuration === true &&
      Number.isSafeInteger(Number(item.durationValue)) &&
      Number(item.durationValue) >= 1 &&
      [DURATION_UNITS.HOURS, DURATION_UNITS.DAYS].includes(item.durationUnit);
    const options = getStandardDurationOptions(
      rentalProductsById[item.productId],
    );
    const currentDuration = parsePricingKey(
      item.durationDisplay || booking.rentalDuration,
    );
    const currentOption = options.find(
      (option) =>
        option.value === currentDuration?.value &&
        option.unit === currentDuration?.unit,
    );
    setRentalItemForm({
      mode: "edit",
      itemId: item.id || null,
      productId: item.productId,
      durationKey: hasCustomDuration
        ? CUSTOM_DURATION_KEY
        : currentOption?.key || "",
      customDurationValue: hasCustomDuration
        ? String(item.durationValue)
        : "",
      customDurationUnit: hasCustomDuration ? item.durationUnit : "",
      agreedPrice: String(item.rentalPrice || ""),
    });
    setRentalItemErrors({});
  };
  const beginRentalItemAdd = () => {
    const product = rentalProducts.find((entry) => entry.available !== false);
    const option = getStandardDurationOptions(product)[0];
    setRentalItemForm({
      mode: "add",
      itemId: null,
      productId: product?.id || "",
      durationKey: option?.key || "",
      customDurationValue: "",
      customDurationUnit: "",
      agreedPrice: option ? String(option.price) : "",
    });
    setRentalItemErrors({});
    rentalItemSubmissionKey.current = null;
  };
  const updateRentalItemProduct = (productId) => {
    const options = getItemOptions(productId);
    const option = options[0];
    setRentalItemForm((previous) => ({
      ...previous,
      productId,
      durationKey: option?.key || "",
      customDurationValue: "",
      customDurationUnit: "",
      agreedPrice: option ? String(option.price) : "",
    }));
    setRentalItemErrors({});
  };
  const updateRentalItemDuration = (durationKey) => {
    if (durationKey === CUSTOM_DURATION_KEY) {
      setRentalItemForm((previous) => ({
        ...previous,
        durationKey,
        customDurationValue: "",
        customDurationUnit: "",
        agreedPrice: "",
      }));
      setRentalItemErrors({});
      return;
    }

    const option = getItemOptions(rentalItemForm.productId).find(
      (entry) => entry.key === durationKey,
    );
    setRentalItemForm((previous) => ({
      ...previous,
      durationKey,
      customDurationValue: "",
      customDurationUnit: "",
      agreedPrice: option ? String(option.price) : "",
    }));
    setRentalItemErrors({});
  };
  const updateRentalItemField = (field, value) => {
    setRentalItemForm((previous) => ({ ...previous, [field]: value }));
    setRentalItemErrors((previous) => ({ ...previous, [field]: "" }));
  };
  const rentalItems = booking.items?.length
    ? booking.items
    : [
        {
          id: null,
          productId: booking.productId,
          productName: booking.productName,
          productImage: booking.productImage,
          durationDisplay: booking.rentalDuration,
          rentalPrice: getRentalBookingOriginalAmount(booking),
        },
      ];
  const availableRentalProducts = rentalProducts.filter(
    (product) =>
      product.available !== false ||
      product.id === rentalItemForm?.productId,
  );
  const formOptions = rentalItemForm
    ? getItemOptions(rentalItemForm.productId)
    : [];
  const configuredPrice = formOptions.find(
    (option) => option.key === rentalItemForm?.durationKey,
  )?.price;
  const submitRentalItem = async () => {
    if (
      !rentalItemForm ||
      rentalItemSubmitting ||
      rentalItemSubmitLock.current ||
      actionLoading ||
      extraChargesUnavailable
    ) {
      return;
    }

    const isCustomDuration =
      rentalItemForm.durationKey === CUSTOM_DURATION_KEY;
    const errors = {};
    if (isCustomDuration) {
      const durationValue = Number(rentalItemForm.customDurationValue);
      if (
        rentalItemForm.customDurationValue === "" ||
        !Number.isSafeInteger(durationValue) ||
        durationValue < 1
      ) {
        errors.customDurationValue =
          "Enter a whole-number duration of at least 1.";
      }
      if (
        ![DURATION_UNITS.HOURS, DURATION_UNITS.DAYS].includes(
          rentalItemForm.customDurationUnit,
        )
      ) {
        errors.customDurationUnit = "Select Hours or Days.";
      }
    }
    const agreedPrice = validateAgreedRentalPrice(
      rentalItemForm.agreedPrice,
    );
    if (!agreedPrice.ok) {
      errors.agreedPrice = agreedPrice.message;
    }
    if (Object.keys(errors).length) {
      setRentalItemErrors(errors);
      return;
    }

    if (
      !rentalItemForm.productId ||
      (!isCustomDuration && !rentalItemForm.durationKey)
    ) {
      toast.error("Select a rental product and configured duration.");
      return;
    }
    setRentalItemErrors({});

    rentalItemSubmitLock.current = true;
    setRentalItemSubmitting(true);
    try {
      const payload = {
        itemId: rentalItemForm.itemId,
        productId: rentalItemForm.productId,
        durationKey: isCustomDuration
          ? CUSTOM_DURATION_KEY
          : rentalItemForm.durationKey,
        ...(isCustomDuration && {
          customDuration: {
            value: Number(rentalItemForm.customDurationValue),
            unit: rentalItemForm.customDurationUnit,
          },
        }),
        agreedPrice: agreedPrice.value,
      };
      let success = false;
      if (rentalItemForm.mode === "add") {
        const submission = JSON.stringify(payload);
        if (rentalItemSubmissionKey.current?.submission !== submission) {
          rentalItemSubmissionKey.current = {
            submission,
            key: globalThis.crypto.randomUUID(),
          };
        }
        success = await onAddRentalProduct?.(booking.id, {
          ...payload,
          submissionKey: rentalItemSubmissionKey.current.key,
        });
      } else {
        success = await onEditRentalProduct?.(booking.id, payload);
      }
      if (success) {
        setRentalItemForm(null);
        rentalItemSubmissionKey.current = null;
      }
    } finally {
      rentalItemSubmitLock.current = false;
      setRentalItemSubmitting(false);
    }
  };

  const updatePayment = (field, value) => {
    setPaymentEdit((previous) => ({
      bookingId: booking.id,
      values: {
        ...(previous?.bookingId === booking.id ? previous.values : paymentBase),
        [field]: value,
      },
    }));
  };

  const submitPaymentRecord = async () => {
    if (
      !onRecordPayment ||
      paymentManagementLocked ||
      paymentSubmitting ||
      paymentSubmitLock.current
    ) {
      return;
    }
    const amount = Number(paymentForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error("Enter the advance amount actually received.");
      return;
    }
    if (!paymentForm.method) {
      toast.error("Select the payment method.");
      return;
    }
    if (amount > remainingAmount) {
      toast.error(
        `Amount cannot exceed the remaining balance (₹${remainingAmount.toLocaleString("en-IN")}).`,
      );
      return;
    }

    paymentSubmitLock.current = true;
    setPaymentSubmitting(true);
    try {
      const submission = JSON.stringify({
        amount,
        paymentType: paymentForm.paymentType,
        method: paymentForm.method,
      });
      if (paymentSubmissionKey.current?.submission !== submission) {
        const storageKey = `rental-payment:${booking.id}`;
        let storedSubmission = null;
        try {
          storedSubmission = JSON.parse(
            window.sessionStorage.getItem(storageKey) || "null",
          );
        } catch {
          window.sessionStorage.removeItem(storageKey);
        }
        const retryKey =
          storedSubmission?.submission === submission
            ? storedSubmission.idempotencyKey
            : globalThis.crypto.randomUUID();
        paymentSubmissionKey.current = {
          submission,
          idempotencyKey: retryKey,
        };
        window.sessionStorage.setItem(
          storageKey,
          JSON.stringify(paymentSubmissionKey.current),
        );
      }
      const success = await onRecordPayment(booking.id, {
        amount,
        paymentType: paymentForm.paymentType,
        method: paymentForm.method,
        idempotencyKey: paymentSubmissionKey.current.idempotencyKey,
      });
      if (success) {
        paymentSubmissionKey.current = null;
        window.sessionStorage.removeItem(`rental-payment:${booking.id}`);
        setPaymentForm({
          amount: "",
          paymentType: paymentForm.paymentType,
          method: paymentForm.method,
        });
      }
      return success;
    } finally {
      paymentSubmitLock.current = false;
      setPaymentSubmitting(false);
    }
  };

  return (
    <div
      className="admin-modal-backdrop fixed inset-0 z-9999 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-4"
      onClick={closeModal}
    >
      {/* Modal card */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="admin-modal-panel flex w-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-zinc-950 shadow-[0_0_60px_rgba(245,166,35,0.10)] sm:rounded-2xl sm:max-w-140 lg:max-w-180 xl:max-w-205"
      >
        {/* ── Sticky header ─────────────────────────────────────────────── */}
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-4 sm:px-6">
          <div>
            <h2 className="text-lg font-bold text-white sm:text-xl lg:text-2xl">
              Rental Details
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400 sm:text-sm">
              Request ID: {booking.requestId}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {booking.bookingSource && (
              <span className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-zinc-300">
                {booking.bookingSource === "Manual" ? "Manual Booking" : "Website Booking"}
              </span>
            )}
            <button
              onClick={closeModal}
              aria-label="Close modal"
              className="rounded-full p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* ── Scrollable body ────────────────────────────────────────────── */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden px-4 py-4 sm:px-6 sm:py-5">
          <div className="space-y-4">
            {/* Customer + Booking */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Customer */}
              <div className="rounded-2xl border border-white/10 bg-black p-4 sm:p-5">
                <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-[#F5A623]">
                  Customer Details
                </h3>
                <dl className="space-y-1.5 text-sm">
                  {[
                    ["Customer ID", booking.customerId || "—"],
                    ["Name", booking.fullName],
                    ["Phone", booking.phone],
                    ["Email", booking.email || "Not provided"],
                    ["Address", booking.address || "Not provided"],
                  ].map(([label, val]) => (
                    <div key={label} className="flex flex-wrap gap-x-2">
                      <dt className="text-zinc-500">{label}:</dt>
                      <dd className="text-zinc-200 break-all">{val || "—"}</dd>
                    </div>
                  ))}
                </dl>

                {/* Action buttons */}
                <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                  <button
                    onClick={handleCall}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/10 bg-gradient-to-br from-green-500/20 to-emerald-500/10 px-4 py-2 text-sm text-white transition hover:bg-white/5 cursor-pointer"
                  >
                    <Phone size={15} />
                    Call
                  </button>
                  <button
                    onClick={handleWhatsApp}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-br from-green-500/20 to-emerald-500/10 px-4 py-2 text-sm text-white transition hover:from-green-500/30 hover:to-emerald-500/20 cursor-pointer"
                  >
                    <FaWhatsapp size={15} />
                    {booking.status === "Confirmed" ? "Confirmation Message" : "Request Status Message"}
                  </button>
                </div>
                <p className="mt-2 text-[11px] text-zinc-500">
                  {booking.status === "Confirmed"
                    ? "Opens WhatsApp with the confirmed-booking message."
                    : "Opens WhatsApp with the request-received status. The message is prefilled — press Send to deliver it."}
                </p>
              </div>

              {/* Booking */}
              <div className="rounded-2xl border border-white/10 bg-black p-4 sm:p-5">
                <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-[#F5A623]">
                  Booking Details
                </h3>
                <dl className="space-y-2 text-sm">
                  <div className="flex flex-wrap gap-x-2">
                    <dt className="text-zinc-500">Request ID:</dt>
                    <dd className="text-zinc-200">{booking.requestId}</dd>
                  </div>
                  <div className="flex flex-wrap gap-x-2">
                    <dt className="text-zinc-500">Booking Date:</dt>
                    <dd className="text-zinc-200">{booking.bookingDate}</dd>
                  </div>
                  <div className="flex flex-wrap gap-x-2">
                    <dt className="text-zinc-500">Pickup Time:</dt>
                    <dd className="text-zinc-200">
                      {pickupTimeEditing ? (
                        <div className="mt-1 min-w-64">
                          <input
                            type="time"
                            step="60"
                            value={pickupTimeValue}
                            onChange={(event) => {
                              setPickupTimeValue(event.target.value);
                              setPickupTimeError("");
                            }}
                            disabled={pickupTimeSubmitting}
                            aria-invalid={Boolean(pickupTimeError)}
                            aria-describedby={
                              pickupTimeError
                                ? "pickup-time-error"
                                : undefined
                            }
                            className={`${inputCls} max-w-64`}
                          />
                          {pickupTimeError && (
                            <p
                              id="pickup-time-error"
                              className="mt-1 text-xs text-red-400"
                            >
                              {pickupTimeError}
                            </p>
                          )}
                          <div className="mt-2 flex gap-2">
                            <button
                              type="button"
                              onClick={savePickupTime}
                              disabled={pickupTimeSubmitting}
                              className="flex items-center gap-1 rounded-lg bg-[#F5A623] px-2.5 py-1.5 text-xs font-semibold text-black disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {pickupTimeSubmitting ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : (
                                <Save size={13} />
                              )}
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={cancelPickupTimeEdit}
                              disabled={pickupTimeSubmitting}
                              className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-zinc-300 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-2">
                          {booking.pickupTime || "—"}
                          {!pickupTimeLocked && (
                            <button
                              type="button"
                              onClick={startPickupTimeEdit}
                              aria-label="Edit pickup time"
                              className="inline-flex items-center gap-1 rounded-lg border border-[#F5A623]/30 px-2 py-1 text-xs text-[#F5A623] transition hover:bg-[#F5A623]/10"
                            >
                              <Pencil size={12} />
                              Edit
                            </button>
                          )}
                        </span>
                      )}
                    </dd>
                  </div>
                  <div className="flex flex-wrap gap-x-2">
                    <dt className="text-zinc-500">Duration:</dt>
                    <dd className="text-zinc-200">{booking.rentalDuration}</dd>
                  </div>
                  <div className="flex flex-wrap gap-x-2">
                    <dt className="text-zinc-500">Source:</dt>
                    <dd className="text-zinc-200">
                      {booking.bookingSource || "Website"}
                      {booking.createdByAdmin
                        ? ` · by ${booking.createdByAdmin}`
                        : ""}
                    </dd>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2">
                    <dt className="text-zinc-500">Status:</dt>
                    <dd>
                      <RentalStatusBadge status={booking.status} />
                    </dd>
                  </div>
                </dl>
              </div>
            </div>

            {/* Rental Products */}
            <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-amber-500/10 to-zinc-950 p-4 backdrop-blur-xl sm:p-5">
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-[#F5A623]">
                Rental Products
              </h3>
              <div className="overflow-x-auto rounded-xl border border-white/10">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="bg-black/40 text-zinc-400">
                    <tr>
                      <th className="px-3 py-2 text-left text-[11px] font-medium uppercase tracking-wide">
                        Rental item
                      </th>
                      <th className="px-2 py-2 text-left text-[11px] font-medium uppercase tracking-wide">
                        Duration
                      </th>
                      <th className="px-3 py-2 text-right text-[11px] font-medium uppercase tracking-wide">
                        Agreed price
                      </th>
                      <th className="px-3 py-2 text-right text-[11px] font-medium uppercase tracking-wide">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rentalItems.map((item) => (
                      <tr
                        key={item.id || `primary-${item.productId}`}
                        className="border-t border-white/5"
                      >
                        <td className="px-3 py-2.5 text-white">
                          {item.productName}
                          {item.category && (
                            <span className="ml-2 text-[11px] text-zinc-500">
                              ({item.category})
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-2.5 text-zinc-400">
                          {item.durationDisplay || "—"}
                          {item.isCustomDuration && (
                            <span className="ml-1.5 rounded bg-white/10 px-1 py-0.5 text-[10px] text-zinc-300">
                              Custom duration
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold text-[#F5A623]">
                          ₹{Number(item.rentalPrice || 0).toLocaleString("en-IN")}
                          {item.isCustomPrice && (
                            <span className="ml-1.5 text-[10px] font-normal text-zinc-400">
                              negotiated
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => beginRentalItemEdit(item)}
                            disabled={
                              !onEditRentalProduct ||
                              actionLoading ||
                              extraChargesUnavailable ||
                              productPricingLoading
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#F5A623]/30 px-2.5 py-1.5 text-xs font-semibold text-[#F5A623] transition hover:bg-[#F5A623]/10 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Pencil size={13} />
                            Edit Product
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-white/10 bg-black/40">
                      <td className="px-3 py-2 text-zinc-300" colSpan={3}>
                        Total before reward
                      </td>
                      <td className="px-3 py-2 text-right font-bold text-white">
                        ₹
                        {Number(
                          getRentalBookingOriginalAmount(booking),
                        ).toLocaleString("en-IN")}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <button
                type="button"
                onClick={beginRentalItemAdd}
                disabled={
                  !onAddRentalProduct ||
                  actionLoading ||
                  extraChargesUnavailable ||
                  productPricingLoading ||
                  rentalItems.length >= MAX_RENTAL_ITEMS ||
                  !rentalProducts.some((product) => product.available !== false)
                }
                className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#F5A623]/30 bg-[#F5A623]/10 px-4 py-2.5 text-sm font-semibold text-[#F5A623] transition hover:bg-[#F5A623]/20 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus size={16} />
                Add Rental Product
              </button>
              {extraChargesUnavailable && (
                <p className="mt-2 text-xs text-zinc-500">
                  Rental products cannot be changed for this rental status.
                </p>
              )}

              {rentalItemForm && (
                <div className="mt-4 rounded-xl border border-[#F5A623]/20 bg-zinc-900/80 p-4">
                  <h4 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[#F5A623]">
                    {rentalItemForm.mode === "add"
                      ? "Add Rental Product"
                      : "Edit Rental Product"}
                  </h4>
                  {productPricingLoading ? (
                    <p className="text-sm text-zinc-400">
                      Loading rental products and prices...
                    </p>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="sm:col-span-2">
                          <label className={labelCls}>Product</label>
                          <select
                            value={rentalItemForm.productId}
                            onChange={(event) =>
                              updateRentalItemProduct(event.target.value)
                            }
                            disabled={rentalItemSubmitting || actionLoading}
                            className={inputCls}
                          >
                            <option value="">Select a rental product</option>
                            {availableRentalProducts.map((product) => (
                              <option key={product.id} value={product.id}>
                                {product.name}
                                {product.available === false
                                  ? " (currently unavailable)"
                                  : ""}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className={labelCls}>Configured duration</label>
                          <select
                            value={rentalItemForm.durationKey}
                            onChange={(event) =>
                              updateRentalItemDuration(event.target.value)
                            }
                            disabled={
                              rentalItemSubmitting ||
                              actionLoading ||
                              !rentalItemForm.productId
                            }
                            className={inputCls}
                          >
                            <option value="">Select a configured duration</option>
                            {formOptions.map((option) => (
                              <option key={option.key} value={option.key}>
                                {option.display} — ₹
                                {option.price.toLocaleString("en-IN")}
                              </option>
                            ))}
                            <option value={CUSTOM_DURATION_KEY}>
                              Custom duration
                            </option>
                          </select>
                          {rentalItemForm.productId &&
                            rentalItemForm.durationKey !==
                              CUSTOM_DURATION_KEY &&
                            formOptions.length === 0 && (
                              <p className="mt-1 text-[11px] text-amber-300">
                                The selected duration is not configured for this product.
                              </p>
                            )}
                          {rentalItemForm.durationKey ===
                            CUSTOM_DURATION_KEY && (
                            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                              <div>
                                <label className={labelCls}>
                                  Duration value
                                </label>
                                <input
                                  type="number"
                                  min="1"
                                  step="1"
                                  required
                                  value={rentalItemForm.customDurationValue}
                                  onChange={(event) =>
                                    updateRentalItemField(
                                      "customDurationValue",
                                      event.target.value,
                                    )
                                  }
                                  disabled={
                                    rentalItemSubmitting || actionLoading
                                  }
                                  aria-invalid={Boolean(
                                    rentalItemErrors.customDurationValue,
                                  )}
                                  className={inputCls}
                                  placeholder="Enter duration"
                                />
                                {rentalItemErrors.customDurationValue && (
                                  <p
                                    role="alert"
                                    className="mt-1 text-[11px] text-red-400"
                                  >
                                    {rentalItemErrors.customDurationValue}
                                  </p>
                                )}
                              </div>
                              <div>
                                <label className={labelCls}>
                                  Duration unit
                                </label>
                                <select
                                  required
                                  value={rentalItemForm.customDurationUnit}
                                  onChange={(event) =>
                                    updateRentalItemField(
                                      "customDurationUnit",
                                      event.target.value,
                                    )
                                  }
                                  disabled={
                                    rentalItemSubmitting || actionLoading
                                  }
                                  aria-invalid={Boolean(
                                    rentalItemErrors.customDurationUnit,
                                  )}
                                  className={inputCls}
                                >
                                  <option value="">Select a unit</option>
                                  <option value={DURATION_UNITS.HOURS}>
                                    Hours
                                  </option>
                                  <option value={DURATION_UNITS.DAYS}>
                                    Days
                                  </option>
                                </select>
                                {rentalItemErrors.customDurationUnit && (
                                  <p
                                    role="alert"
                                    className="mt-1 text-[11px] text-red-400"
                                  >
                                    {rentalItemErrors.customDurationUnit}
                                  </p>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                        <div>
                          <label className={labelCls}>Agreed price per item</label>
                          <input
                            type="number"
                            min="0.01"
                            max={MAX_RENTAL_ITEM_PRICE}
                            step="0.01"
                            required
                            value={rentalItemForm.agreedPrice}
                            onChange={(event) =>
                              updateRentalItemField(
                                "agreedPrice",
                                event.target.value,
                              )
                            }
                            disabled={rentalItemSubmitting || actionLoading}
                            aria-invalid={Boolean(rentalItemErrors.agreedPrice)}
                            className={inputCls}
                            placeholder="Enter agreed price"
                          />
                          {rentalItemErrors.agreedPrice && (
                            <p
                              role="alert"
                              className="mt-1 text-[11px] text-red-400"
                            >
                              {rentalItemErrors.agreedPrice}
                            </p>
                          )}
                          {configuredPrice != null && (
                            <p className="mt-1 text-[11px] text-zinc-500">
                              Configured price: ₹
                              {configuredPrice.toLocaleString("en-IN")}
                            </p>
                          )}
                        </div>
                      </div>
                      {rentalItemForm.agreedPrice &&
                        configuredPrice != null &&
                        Number(rentalItemForm.agreedPrice) !== configuredPrice && (
                          <p className="mt-2 text-xs text-amber-300">
                            This agreed price differs from the configured product price.
                          </p>
                        )}
                      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                        <button
                          type="button"
                          onClick={submitRentalItem}
                          disabled={
                            rentalItemSubmitting ||
                            actionLoading ||
                            extraChargesUnavailable ||
                            !rentalItemForm.durationKey ||
                            !rentalItemForm.productId ||
                            (rentalItemForm.mode === "add" &&
                              !onAddRentalProduct) ||
                            (rentalItemForm.mode === "edit" &&
                              !onEditRentalProduct)
                          }
                          className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#F5A623] px-4 py-2.5 text-sm font-bold text-black transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {rentalItemSubmitting ? (
                            <>
                              <Loader2 size={15} className="animate-spin" />
                              Saving...
                            </>
                          ) : rentalItemForm.mode === "add" ? (
                            "Add Product"
                          ) : (
                            "Save Product"
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRentalItemForm(null);
                            rentalItemSubmissionKey.current = null;
                          }}
                          disabled={rentalItemSubmitting || actionLoading}
                          className="rounded-xl border border-white/10 px-4 py-2.5 text-sm font-semibold text-zinc-300 transition hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Cancel
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Rental Extension / Extra Charges */}
            <div className="rounded-2xl border border-white/10 bg-black p-4 sm:p-5">
              <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-[#F5A623]">
                Rental Extension / Extra Charges
              </h3>

              {extraChargeFormOpen && !extraChargesUnavailable ? (
                <div className="mt-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className={labelCls}>Extra Hours</label>
                      <input
                        type="number"
                        min="0.1"
                        step="0.1"
                        value={extraChargeForm.extraHours}
                        onChange={(event) =>
                          setExtraChargeForm((previous) => ({
                            ...previous,
                            extraHours: event.target.value,
                          }))
                        }
                        className={inputCls}
                        placeholder="3"
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Extra Amount</label>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={extraChargeForm.extraAmount}
                        onChange={(event) =>
                          setExtraChargeForm((previous) => ({
                            ...previous,
                            extraAmount: event.target.value,
                          }))
                        }
                        className={inputCls}
                        placeholder="300"
                      />
                    </div>
                  </div>

                  <div className="mt-3">
                    <label className={labelCls}>Note (optional)</label>
                    <textarea
                      rows={2}
                      value={extraChargeForm.note}
                      onChange={(event) =>
                        setExtraChargeForm((previous) => ({
                          ...previous,
                          note: event.target.value,
                        }))
                      }
                      className={`${inputCls} resize-none`}
                      placeholder="Customer returned equipment late"
                    />
                  </div>

                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      onClick={handleAddExtraCharge}
                      disabled={extraChargeSubmitting || actionLoading}
                      className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#F5A623] to-[#f0b64a] px-4 py-2.5 text-sm font-bold text-black transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-70 cursor-pointer"
                    >
                      {extraChargeSubmitting ? (
                        <>
                          <Loader2 size={15} className="animate-spin" />
                          Saving...
                        </>
                      ) : (
                        "Save Extra Charge"
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={cancelExtraCharge}
                      disabled={extraChargeSubmitting || actionLoading}
                      className="flex-1 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-semibold text-zinc-300 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <button
                    type="button"
                    onClick={() => setExtraChargeFormOpen(true)}
                    disabled={!onAddExtraCharge || extraChargesUnavailable}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#F5A623] to-[#f0b64a] px-4 py-2.5 text-sm font-bold text-black transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                  >
                    Add Extra Charge
                  </button>
                  {extraChargesUnavailable && (
                    <p className="mt-2 text-xs text-zinc-500">
                      Extra charges are not available for this rental status.
                    </p>
                  )}
                </div>
              )}

              {extraCharges.length ? (
                <div className="mt-4 overflow-hidden rounded-xl border border-white/10">
                  <div className="border-b border-white/10 px-3 py-2.5">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                      Extra Charge History
                    </h4>
                  </div>
                  <div className="divide-y divide-white/5">
                    {extraCharges.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex items-start justify-between gap-3 px-3 py-2.5 text-sm"
                      >
                        <div>
                          <div className="font-medium text-white">
                            {Number(entry.extraHours || 0).toLocaleString("en-IN")} hrs
                          </div>
                          {entry.note && (
                            <div className="mt-0.5 text-xs text-zinc-400">
                              {entry.note}
                            </div>
                          )}
                        </div>
                        <div className="text-right">
                          <div className="font-semibold text-[#F5A623]">
                            ₹{Number(entry.extraAmount || 0).toLocaleString("en-IN")}
                          </div>
                          <div className="text-[10px] text-zinc-500">
                            {new Date(entry.createdAt).toLocaleDateString("en-IN")}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="border-t border-white/10 bg-zinc-900/80 px-3 py-2.5 text-sm text-zinc-200">
                    <span className="text-zinc-400">Total Extra Charges:</span>{" "}
                    <span className="font-bold text-[#F5A623]">
                      ₹{totalExtraCharges.toLocaleString("en-IN")}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="mt-3 rounded-xl border border-dashed border-white/10 bg-zinc-900/60 p-3 text-sm text-zinc-400">
                  No extra charges recorded yet.
                </div>
              )}
            </div>

            {/* Payment Management */}
            <div className="rounded-2xl border border-white/10 bg-black p-4 sm:p-5">
              <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-[#F5A623]">
                Payment Management
              </h3>
              {paymentManagementLocked && (
                <p className="mb-4 rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-xs text-amber-300">
                  Payment management is unavailable for this rental status.
                </p>
              )}

              {/* Inputs for rental amount / other discount */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>
                    Original Amount (before discount)
                  </label>
                  <input
                    type="number"
                    value={payment.totalRent}
                    min="0"
                    step="0.01"
                    disabled={paymentManagementLocked}
                    onChange={(e) =>
                      updatePayment("totalRent", Number(e.target.value))
                    }
                    className={`${inputCls} disabled:cursor-not-allowed disabled:opacity-50`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Other Discount</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={payment.otherDiscount}
                    disabled={paymentManagementLocked}
                    onChange={(e) =>
                      updatePayment("otherDiscount", Number(e.target.value))
                    }
                    className={`${inputCls} disabled:cursor-not-allowed disabled:opacity-50`}
                  />
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-3 text-sm">
                <span className="text-zinc-400">
                  Reward Discount
                  {booking.rewardId ? ` · ${booking.rewardId}` : ""}
                </span>
                <span className="font-semibold text-emerald-400">
                  -₹{rewardDiscount.toLocaleString("en-IN")}
                </span>
              </div>

              {/* Summary cards */}
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
                <div className="rounded-xl border border-white/10 bg-zinc-900 p-4">
                  <p className="text-xs text-zinc-500">Final Rent</p>
                  <p className="mt-1.5 text-xl font-bold text-white sm:text-2xl">
                    ₹{finalRent.toLocaleString("en-IN")}
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-zinc-900 p-4">
                  <p className="text-xs text-zinc-500">Advance Expected</p>
                  <p className="mt-1.5 text-xl font-bold text-zinc-300 sm:text-2xl">
                    ₹{advanceExpected.toLocaleString("en-IN")}
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-zinc-900 p-4">
                  <p className="text-xs text-zinc-500">
                    Advance Received{" "}
                    {advanceVerified ? (
                      <BadgeCheck size={14} className="inline text-green-400" />
                    ) : null}
                  </p>
                  <p
                    className={`mt-1.5 text-xl font-bold sm:text-2xl ${
                      advanceVerified ? "text-green-400" : "text-zinc-500"
                    }`}
                  >
                    ₹{advanceReceived.toLocaleString("en-IN")}
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-zinc-900 p-4">
                  <p className="text-xs text-zinc-500">Remaining</p>
                  <p className="mt-1.5 text-xl font-bold text-[#F5A623] sm:text-2xl">
                    ₹{remainingAmount.toLocaleString("en-IN")}
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-zinc-900 p-4">
                  <p className="text-xs text-zinc-500">Total Payments</p>
                  <p className="mt-1.5 text-xl font-bold text-zinc-200 sm:text-2xl">
                    ₹{totalVerifiedPayments.toLocaleString("en-IN")}
                  </p>
                </div>
              </div>

              {overpaidAmount > 0 && (
                <p className="mt-3 rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-xs text-amber-300">
                  Verified payments exceed the current rental total by ₹
                  {overpaidAmount.toLocaleString("en-IN")}. Review this amount
                  for any refund or credit.
                </p>
              )}

              {advanceVerified && (
                <p className="mt-2 text-[11px] text-green-400/80">
                  ✓ Verified by {booking.advanceVerifiedBy || "admin"}
                  {booking.advanceVerifiedAt
                    ? ` on ${new Date(booking.advanceVerifiedAt).toLocaleString()}`
                    : ""}
                  {booking.advancePaymentMethod
                    ? ` · ${booking.advancePaymentMethod}`
                    : ""}
                  {booking.advancePaymentRef
                    ? ` · Ref: ${booking.advancePaymentRef}`
                    : ""}
                </p>
              )}
              {!advanceVerified && advanceExpected > 0 && (
                <p className="mt-2 text-[11px] text-zinc-500">
                  An advance of ₹{advanceExpected.toLocaleString("en-IN")} was
                  expected but not yet recorded as received. It does not count
                  as paid.
                </p>
              )}

              <div className="mt-4 overflow-hidden rounded-xl border border-white/10">
                <div className="border-b border-white/10 px-3 py-2.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                    Payment History
                  </h4>
                </div>
                {paymentHistory.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[700px] text-sm">
                      <thead className="bg-zinc-900 text-left text-[11px] uppercase tracking-wide text-zinc-500">
                        <tr>
                          <th className="px-3 py-2">Type</th>
                          <th className="px-3 py-2">Amount</th>
                          <th className="px-3 py-2">Method</th>
                          <th className="px-3 py-2">Verification</th>
                          <th className="px-3 py-2">Recorded</th>
                          <th className="px-3 py-2 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {paymentHistory.map((entry) => (
                          <tr
                            key={entry.id}
                            className="border-t border-white/5 text-zinc-300"
                          >
                            <td className="px-3 py-2">{entry.paymentType}</td>
                            <td className="px-3 py-2 font-semibold text-white">
                              ₹{Number(entry.amount || 0).toLocaleString("en-IN")}
                            </td>
                            <td className="px-3 py-2">{entry.method || "—"}</td>
                            <td
                              className={`px-3 py-2 ${
                                entry.verified
                                  ? "text-green-400"
                                  : "text-amber-400"
                              }`}
                            >
                              {entry.verified
                                ? `Verified${entry.verifiedBy ? ` by ${entry.verifiedBy}` : ""}`
                                : "Not verified"}
                            </td>
                            <td className="px-3 py-2">
                              {entry.verifiedAt || entry.createdAt
                                ? new Date(
                                    entry.verifiedAt || entry.createdAt,
                                  ).toLocaleString("en-IN")
                                : "—"}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <button
                                type="button"
                                onClick={() => requestPaymentDelete(entry)}
                                disabled={paymentDeleteSubmitting || actionLoading}
                                title="Delete payment"
                                aria-label="Delete payment"
                                className="rounded-lg border border-white/10 bg-gradient-to-br from-red-500/20 to-rose-500/10 p-1.5 text-red-400 transition hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <Trash2 size={15} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="px-3 py-3 text-xs text-zinc-500">
                    No payments recorded yet.
                  </p>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  onClick={handleSave}
                  disabled={actionLoading || paymentManagementLocked}
                  className="flex items-center gap-2 rounded-xl bg-[#F5A623] px-5 py-2.5 text-sm font-semibold text-black transition hover:bg-amber-400 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Save size={16} />
                  Save Amount Details
                </button>
                <span className="text-[11px] text-zinc-500">
                  Amount changes cannot modify the recorded advance.
                </span>
              </div>

              {/* Record verified advance payment */}
              <div className="mt-4 rounded-xl border border-white/10 bg-zinc-900/50 p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-300">
                  Record Payment
                </p>
                <p className="mb-3 text-xs text-[#F5A623]">
                  Outstanding balance: ₹{remainingAmount.toLocaleString("en-IN")}
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                  <div>
                    <label className={labelCls}>Payment type</label>
                    <select
                      value={paymentForm.paymentType}
                      disabled={paymentManagementLocked}
                      onChange={(e) =>
                        setPaymentForm((prev) => ({
                          ...prev,
                          paymentType: e.target.value,
                        }))
                      }
                      className={`${inputCls} disabled:cursor-not-allowed disabled:opacity-50`}
                    >
                      {RENTAL_PAYMENT_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {type}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>Amount received</label>
                    <input
                      type="number"
                      min="0"
                      max={remainingAmount}
                      step="0.01"
                      value={paymentForm.amount}
                      disabled={paymentManagementLocked}
                      onChange={(e) =>
                        setPaymentForm((prev) => ({
                          ...prev,
                          amount: e.target.value,
                        }))
                      }
                      className={`${inputCls} disabled:cursor-not-allowed disabled:opacity-50`}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Method</label>
                    <select
                      value={paymentForm.method}
                      disabled={paymentManagementLocked}
                      onChange={(e) =>
                        setPaymentForm((prev) => ({
                          ...prev,
                          method: e.target.value,
                        }))
                      }
                      className={`${inputCls} disabled:cursor-not-allowed disabled:opacity-50`}
                    >
                      {RENTAL_PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-end">
                    <button
                      onClick={submitPaymentRecord}
                      disabled={
                        paymentSubmitting ||
                        actionLoading ||
                        paymentManagementLocked ||
                        remainingAmount <= 0
                      }
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-green-700 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {paymentSubmitting ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          Recording...
                        </>
                      ) : (
                        `Record ${paymentForm.paymentType}`
                      )}
                    </button>
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-zinc-500">
                  Recording a payment verifies that money was actually
                  received. Each advance or balance payment is stored separately.
                </p>
              </div>
              {paymentToDelete &&
                typeof document !== "undefined" &&
                createPortal(
                <div
                  className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
                  onClick={(event) => {
                    event.stopPropagation();
                    if (event.target === event.currentTarget) closePaymentDelete();
                  }}
                >
                  <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="delete-payment-title"
                    aria-describedby="delete-payment-warning"
                    onClick={(event) => event.stopPropagation()}
                    className="w-full max-w-md rounded-2xl border border-white/10 bg-zinc-950 p-5 shadow-[0_0_60px_rgba(0,0,0,0.65)]"
                  >
                    <h2
                      id="delete-payment-title"
                      className="text-lg font-bold text-white"
                    >
                      Delete payment record?
                    </h2>
                    <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-xl border border-white/10 bg-zinc-900 p-3 text-sm">
                      <dt className="text-zinc-500">Type</dt>
                      <dd className="text-right text-zinc-200">
                        {paymentToDelete.paymentType}
                      </dd>
                      <dt className="text-zinc-500">Amount</dt>
                      <dd className="text-right font-semibold text-white">
                        ₹{Number(paymentToDelete.amount || 0).toLocaleString("en-IN")}
                      </dd>
                      <dt className="text-zinc-500">Method</dt>
                      <dd className="text-right text-zinc-200">
                        {paymentToDelete.method || "—"}
                      </dd>
                      <dt className="text-zinc-500">Recorded</dt>
                      <dd className="text-right text-zinc-200">
                        {paymentToDelete.verifiedAt || paymentToDelete.createdAt
                          ? new Date(
                              paymentToDelete.verifiedAt || paymentToDelete.createdAt,
                            ).toLocaleString("en-IN")
                          : "—"}
                      </dd>
                    </dl>
                    <p
                      id="delete-payment-warning"
                      className="mt-4 text-sm leading-6 text-amber-300"
                    >
                      This will remove this payment and recalculate the advance
                      received, total payments and remaining balance. This action cannot
                      be undone.
                    </p>
                    {paymentDeleteError && (
                      <p
                        role="alert"
                        className="mt-3 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm text-red-300"
                      >
                        {paymentDeleteError}
                      </p>
                    )}
                    <div className="mt-5 flex justify-end gap-3">
                      <button
                        ref={paymentDeleteCancelRef}
                        type="button"
                        onClick={closePaymentDelete}
                        disabled={paymentDeleteSubmitting}
                        className="rounded-xl border border-white/10 px-4 py-2.5 text-sm font-semibold text-zinc-300 transition hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={confirmPaymentDelete}
                        disabled={paymentDeleteSubmitting}
                        className="flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {paymentDeleteSubmitting ? (
                          <>
                            <Loader2 size={15} className="animate-spin" />
                            Deleting...
                          </>
                        ) : (
                          "Delete Payment"
                        )}
                      </button>
                    </div>
                  </div>
                </div>,
                document.body,
              )}
            </div>

            {/* Status actions */}
            <div className="rounded-2xl border border-white/10 bg-black p-4 sm:p-5">
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-[#F5A623]">
                Actions
              </h3>

              {booking.status === "Pending" && (
                <div className="mb-4 rounded-xl border border-blue-500/20 bg-blue-500/5 p-3">
                  <p className="mb-2 text-xs text-zinc-400">
                    The rental can be confirmed with or without an advance.
                    Only recorded payments reduce the remaining balance.
                  </p>
                  <button
                    onClick={handleConfirmRental}
                    disabled={!canConfirm || confirmSubmitting || actionLoading}
                    title={
                      canConfirm
                        ? "Confirm this rental with or without an advance"
                        : "Confirm this rental"
                    }
                    className="flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {confirmSubmitting || actionLoading ? (
                      <>
                        <Loader2 size={15} className="animate-spin" />
                        Working...
                      </>
                    ) : (
                      <>
                        <BadgeCheck size={16} />
                        Confirm Rental
                      </>
                    )}
                  </button>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {availableStatusTransitions
                  .filter((status) => status !== "Confirmed")
                  .map((status) => (
                    <button
                      key={status}
                      onClick={() => handleStatusAction(status)}
                      disabled={actionLoading}
                      className="rounded-xl border border-white/10 px-3 py-2 text-sm text-zinc-300 transition hover:bg-white/5 disabled:opacity-60"
                    >
                      Mark {status}
                    </button>
                  ))}
                <button
                  onClick={handleDelete}
                  disabled={actionLoading}
                  className="flex items-center gap-2 rounded-xl border border-red-500/20 px-3 py-2 text-sm text-red-400 transition hover:bg-red-500/10 disabled:opacity-60"
                >
                  <Trash2 size={15} /> Delete
                </button>
              </div>
            </div>

            {booking.notes && (
              <div className="rounded-2xl border border-white/10 bg-black p-4 sm:p-5">
                <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-[#F5A623]">
                  Notes
                </h3>
                <p className="text-sm text-zinc-300">{booking.notes}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
