// Example using Zod or simple schema validator
const validateBookingPayload = (data) => {
  const errors = [];
  if (!data.packageId) errors.push("packageId is required");
  if (!data.travelerCount || data.travelerCount < 1) errors.push("Valid travelerCount is required");
  if (!data.startDate) errors.push("startDate is required");
  return { isValid: errors.length === 0, errors };
};

module.exports = { validateBookingPayload };