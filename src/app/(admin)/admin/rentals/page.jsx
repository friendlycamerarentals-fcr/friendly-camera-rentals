"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import RentalStats from "@/components/admin/rentals/RentalStats";
import RentalFilters from "@/components/admin/rentals/RentalFilters";
import RentalTable from "@/components/admin/rentals/RentalTable";
import RentalDetailsModal from "@/components/admin/rentals/RentalDetailsModal";
import RentalDeleteConfirmation from "@/components/admin/rentals/RentalDeleteConfirmation";
import ManualRentalForm from "@/components/admin/rentals/ManualRentalForm";
import { openRentalWhatsApp } from "@/lib/whatsappBookingMessage";

const MS = { "24h": 864e5, "7d": 6048e5, "30d": 2592e6, "365d": 31536e6 };

function filterAndSort(bookings, { search, status, time, sortBy, now }) {
  let result = [...bookings];

  if (search) {
    const q = search.toLowerCase();
    result = result.filter(
      (b) =>
        b.requestId.toLowerCase().includes(q) ||
        b.fullName.toLowerCase().includes(q) ||
        b.phone.includes(q) ||
        b.email?.toLowerCase().includes(q),
    );
  }

  if (status !== "all") {
    result = result.filter((b) => b.status === status);
  }

  if (time !== "all" && MS[time]) {
    result = result.filter(
      (b) => now - new Date(b.createdAt).getTime() <= MS[time],
    );
  }

  result.sort((a, b) => {
    switch (sortBy) {
      case "oldest":
        return new Date(a.createdAt) - new Date(b.createdAt);
      case "high":
        return b.totalAmount - a.totalAmount;
      case "low":
        return a.totalAmount - b.totalAmount;
      default:
        return new Date(b.createdAt) - new Date(a.createdAt);
    }
  });

  return result;
}

export default function RentalsPage() {
  const [bookings, setBookings] = useState([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [time, setTime] = useState("all");
  const [sortBy, setSortBy] = useState("latest");
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [openModal, setOpenModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [manualFormOpen, setManualFormOpen] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [rentalToDelete, setRentalToDelete] = useState(null);
  const [rentalDeleteSubmitting, setRentalDeleteSubmitting] = useState(false);
  const [rentalDeleteError, setRentalDeleteError] = useState("");
  const [now] = useState(() => Date.now());
  const rentalDeleteLock = useRef(false);
  const rentalDeleteTriggerRef = useRef(null);

  useEffect(() => {
    if (!rentalToDelete) rentalDeleteTriggerRef.current?.focus();
  }, [rentalToDelete]);

  useEffect(() => {
    let active = true;

    fetch("/api/rental-requests")
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.message || "Failed to load rental requests");
        }
        if (active) setBookings(result.data || []);
      })
      .catch((error) => {
        console.error(error);
        toast.error("Failed to load rental requests");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const filteredBookings = useMemo(
    () => filterAndSort(bookings, { search, status, time, sortBy, now }),
    [bookings, search, status, time, sortBy, now],
  );

  const handleView = (booking) => {
    setSelectedBooking(booking);
    setOpenModal(true);
  };

  const handleCloseModal = () => {
    setOpenModal(false);
    setSelectedBooking(null);
  };

  const handleStatusChange = async (id, nextStatus) => {
    try {
      setActionLoadingId(id);
      const response = await fetch(`/api/rental-requests/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const result = await response.json();
      if (!response.ok || !result.success)
        throw new Error(result.message || "Failed to update status");
      setBookings((prev) =>
        prev.map((booking) =>
          booking.id === id ? { ...booking, ...result.data } : booking,
        ),
      );
      if (selectedBooking?.id === id) {
        setSelectedBooking((prev) => ({ ...prev, ...result.data }));
      }
      toast.success(
        nextStatus === "Confirmed"
          ? "Rental confirmed."
          : "Rental request updated.",
      );
      return true;
    } catch (error) {
      toast.error(error.message || "Failed to update status");
      return false;
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleRecordPayment = async (id, paymentPayload) => {
    try {
      setActionLoadingId(id);
      const response = await fetch(`/api/rental-requests/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payment: paymentPayload }),
      });
      const result = await response.json();
      if (!response.ok || !result.success)
        throw new Error(result.message || "Failed to record advance payment");

      setBookings((prev) =>
        prev.map((booking) =>
          booking.id === id ? { ...booking, ...result.data } : booking,
        ),
      );
      if (selectedBooking?.id === id) {
        setSelectedBooking((prev) => ({ ...prev, ...result.data }));
      }
      toast.success(
        `${result.paymentRecord?.paymentType || paymentPayload.paymentType || "Payment"} payment recorded and verified (${result.paymentRecord?.method || "payment"}).`,
      );
      return true;
    } catch (error) {
      toast.error(error.message || "Failed to record advance payment");
      return false;
    } finally {
      setActionLoadingId(null);
    }
  };

  const refreshRentals = async (selectedId) => {
    const response = await fetch("/api/rental-requests");
    const result = await response.json();
    if (!response.ok || !result.success) {
      throw new Error(result.message || "Failed to refresh rental requests.");
    }

    const refreshedBookings = result.data || [];
    setBookings(refreshedBookings);
    if (selectedId && selectedBooking?.id === selectedId) {
      const refreshedBooking = refreshedBookings.find(
        (booking) => booking.id === selectedId,
      );
      if (refreshedBooking) setSelectedBooking(refreshedBooking);
    }
  };

  const handleDeletePayment = async (id, paymentId) => {
    try {
      setActionLoadingId(id);
      const response = await fetch(
        `/api/admin/rentals/${id}/payments/${paymentId}`,
        { method: "DELETE" },
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        if (response.status === 409) {
          try {
            await refreshRentals(id);
          } catch (refreshError) {
            console.error("[RENTAL_PAYMENT_DELETE_REFRESH]", refreshError);
          }
        }
        return {
          success: false,
          message: result.message || "Failed to delete payment record.",
        };
      }

      setBookings((prev) =>
        prev.map((booking) =>
          booking.id === id ? { ...booking, ...result.data } : booking,
        ),
      );
      if (selectedBooking?.id === id) {
        setSelectedBooking((prev) => ({ ...prev, ...result.data }));
      }

      toast.success("Payment record deleted.");
      return { success: true };
    } catch (error) {
      return {
        success: false,
        message: error.message || "Failed to delete payment record.",
      };
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleManualCreated = (booking) => {
    if (booking) {
      setBookings((prev) => [booking, ...prev]);
    }
  };

  const handleWhatsAppAction = (booking) => {
    if (!openRentalWhatsApp(booking)) {
      toast.error("No valid phone number is saved on this booking.");
    }
  };

  const handleDelete = async (id) => {
    try {
      const response = await fetch(`/api/rental-requests/${id}`, {
        method: "DELETE",
      });
      const result = await response.json();
      if (!response.ok || !result.success)
        throw new Error(result.message || "Failed to delete request");
      setBookings((prev) => prev.filter((booking) => booking.id !== id));
      if (selectedBooking?.id === id) {
        handleCloseModal();
      }
      toast.success("Rental request deleted.");
    } catch (error) {
      toast.error(error.message || "Failed to delete request");
    }
  };

  const requestRentalDelete = (booking) => {
    if (!booking || rentalDeleteLock.current || actionLoadingId === booking.id) {
      return;
    }
    rentalDeleteTriggerRef.current =
      typeof document === "undefined" ? null : document.activeElement;
    setRentalDeleteError("");
    setRentalToDelete(booking);
  };

  const closeRentalDelete = () => {
    if (rentalDeleteLock.current) return;
    setRentalDeleteError("");
    setRentalToDelete(null);
  };

  const confirmRentalDelete = async () => {
    if (!rentalToDelete || rentalDeleteLock.current) return;

    rentalDeleteLock.current = true;
    setRentalDeleteSubmitting(true);
    setRentalDeleteError("");
    try {
      const response = await fetch(
        `/api/rental-requests/${rentalToDelete.id}`,
        { method: "DELETE" },
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        if (response.status === 404 || result.alreadyDeleted) {
          try {
            await refreshRentals();
          } catch (refreshError) {
            console.error("[RENTAL_DELETE_REFRESH]", refreshError);
          }
        }
        setRentalDeleteError(
          result.message || "Failed to delete rental booking.",
        );
        return;
      }

      setBookings((prev) =>
        prev.filter((booking) => booking.id !== rentalToDelete.id),
      );
      if (selectedBooking?.id === rentalToDelete.id) handleCloseModal();
      setRentalToDelete(null);
      toast.success("Rental booking deleted.");
      try {
        await refreshRentals();
      } catch (refreshError) {
        console.error("[RENTAL_DELETE_REFRESH]", refreshError);
        toast.error("Rental deleted, but the list could not be refreshed.");
      }
    } catch (error) {
      setRentalDeleteError(
        error.message || "Failed to delete rental booking.",
      );
    } finally {
      rentalDeleteLock.current = false;
      setRentalDeleteSubmitting(false);
    }
  };

  const handleSavePayment = async (id, payload) => {
    try {
      setActionLoadingId(id);
      const response = await fetch(`/api/rental-requests/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok || !result.success)
        throw new Error(result.message || "Failed to save payment details");

      setBookings((prev) =>
        prev.map((booking) =>
          booking.id === id ? { ...booking, ...result.data } : booking,
        ),
      );

      if (selectedBooking?.id === id) {
        setSelectedBooking((prev) => ({ ...prev, ...result.data }));
      }

      return true;
    } catch (error) {
      toast.error(error.message || "Failed to save payment details");
      return false;
    } finally {
      setActionLoadingId(null);
    }
  };

  const handlePickupTimeSave = async (id, payload) => {
    try {
      setActionLoadingId(id);
      const response = await fetch(`/api/rental-requests/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pickupTimeUpdate: payload }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed to update pickup time");
      }

      setBookings((prev) =>
        prev.map((booking) =>
          booking.id === id ? { ...booking, ...result.data } : booking,
        ),
      );
      if (selectedBooking?.id === id) {
        setSelectedBooking((prev) => ({ ...prev, ...result.data }));
      }
      return true;
    } catch (error) {
      toast.error(error.message || "Failed to update pickup time");
      return false;
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleRentalItemMutation = async (id, operation, payload) => {
    try {
      setActionLoadingId(id);
      const response = await fetch(`/api/rental-requests/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [operation]: payload }),
      });
      const result = await response.json();
      if (!response.ok || !result.success)
        throw new Error(result.message || "Failed to update rental products");

      setBookings((prev) =>
        prev.map((booking) =>
          booking.id === id ? { ...booking, ...result.data } : booking,
        ),
      );
      if (selectedBooking?.id === id) {
        setSelectedBooking((prev) => ({ ...prev, ...result.data }));
      }

      toast.success(
        operation === "addRentalItem"
          ? "Rental product added successfully."
          : "Rental product updated successfully.",
      );
      return true;
    } catch (error) {
      toast.error(error.message || "Failed to update rental products");
      return false;
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleEditRentalProduct = (id, payload) =>
    handleRentalItemMutation(id, "rentalItemUpdate", payload);
  const handleAddRentalProduct = (id, payload) =>
    handleRentalItemMutation(id, "addRentalItem", payload);

  const handleAddExtraCharge = async (id, payload) => {
    try {
      setActionLoadingId(id);
      const response = await fetch(`/api/rental-requests/${id}/extra-charges`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok || !result.success)
        throw new Error(result.message || "Failed to add extra charge");

      const updatedRental = result.data?.rental || result.data;
      setBookings((prev) =>
        prev.map((booking) =>
          booking.id === id ? { ...booking, ...updatedRental } : booking,
        ),
      );

      if (selectedBooking?.id === id) {
        setSelectedBooking((prev) => ({ ...prev, ...updatedRental }));
      }

      toast.success("Extra charge added successfully.");
      return true;
    } catch (error) {
      toast.error(error.message || "Failed to add extra charge");
      return false;
    } finally {
      setActionLoadingId(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-white">📸 Rentals</h1>
          <p className="mt-2 text-zinc-400">
            Manage rental bookings and customers.
          </p>
        </div>
        <button
          onClick={() => setManualFormOpen(true)}
          className="flex items-center gap-2 rounded-xl bg-[#F5A623] px-4 py-2.5 text-sm font-bold text-black transition hover:bg-[#F5A623]/90 cursor-pointer"
        >
          + Manual Booking
        </button>
      </div>

      <RentalStats bookings={filteredBookings} />

      <RentalFilters
        search={search}
        setSearch={setSearch}
        status={status}
        setStatus={setStatus}
        time={time}
        setTime={setTime}
      />

      {loading ? (
        <div className="rounded-2xl border border-white/10 bg-zinc-950 p-8 text-center text-zinc-400">
          Loading rental requests...
        </div>
      ) : (
        <RentalTable
          bookings={filteredBookings}
          onView={handleView}
          onStatusChange={handleStatusChange}
          onDelete={requestRentalDelete}
          actionLoadingId={actionLoadingId}
        />
      )}

      <RentalDetailsModal
        open={openModal}
        booking={selectedBooking}
        onClose={handleCloseModal}
        onStatusChange={handleStatusChange}
        onDelete={handleDelete}
        onSave={handleSavePayment}
        onRecordPayment={handleRecordPayment}
        onDeletePayment={handleDeletePayment}
        onWhatsApp={handleWhatsAppAction}
        onAddExtraCharge={handleAddExtraCharge}
        onEditRentalProduct={handleEditRentalProduct}
        onAddRentalProduct={handleAddRentalProduct}
        onPickupTimeSave={handlePickupTimeSave}
        actionLoading={Boolean(actionLoadingId)}
      />

      <RentalDeleteConfirmation
        booking={rentalToDelete}
        paymentTotal={
          rentalToDelete
            ? Array.isArray(rentalToDelete.paymentHistory) &&
              rentalToDelete.paymentHistory.length
              ? rentalToDelete.paymentHistory
                  .filter((payment) => !payment.deletedAt)
                  .reduce(
                    (total, payment) => total + Number(payment.amount || 0),
                    0,
                  )
              : Number(
                  rentalToDelete.paymentSummary?.totalVerifiedPayments ??
                    rentalToDelete.advanceAmount ??
                    0,
                )
            : 0
        }
        deleting={rentalDeleteSubmitting}
        error={rentalDeleteError}
        onCancel={closeRentalDelete}
        onConfirm={confirmRentalDelete}
      />

      <ManualRentalForm
        open={manualFormOpen}
        onClose={() => setManualFormOpen(false)}
        onCreated={handleManualCreated}
      />
    </div>
  );
}
