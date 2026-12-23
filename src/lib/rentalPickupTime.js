export const validateRentalPickupTime = (value) => {
  if (typeof value !== "string" || !value.trim()) {
    return { ok: false, message: "Pickup time is required." };
  }

  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  if (!match) {
    return {
      ok: false,
      message: "Enter a valid 24-hour pickup time in HH:mm format.",
    };
  }

  return { ok: true, value: value.trim() };
};
