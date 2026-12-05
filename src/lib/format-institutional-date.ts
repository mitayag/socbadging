const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const manilaOffsetMs = 8 * 60 * 60 * 1000;

export function formatInstitutionalDate(value: Date | null, empty = "Not available") {
  if (!value) return empty;
  const shifted = new Date(value.getTime() + manilaOffsetMs);
  const year = shifted.getUTCFullYear();
  const month = months[shifted.getUTCMonth()];
  const day = shifted.getUTCDate();
  const rawHours = shifted.getUTCHours();
  const meridiem = rawHours >= 12 ? "PM" : "AM";
  const hours = rawHours % 12 || 12;
  const minutes = String(shifted.getUTCMinutes()).padStart(2, "0");
  return `${month} ${day}, ${year} at ${hours}:${minutes} ${meridiem}`;
}
