export const fields = {
  assetTag: "Asset number", serial: "Serial number", maker: "Manufacturer",
  model: "Model", platform: "Operating system", ownership: "Ownership",
  employee: "Assigned employee", branch: "Branch"
};
export const states = ["Normal", "Lost", "Stolen", "Recovered"];
export function imei(value) {
  const digits = String(value ?? "").replace(/[ -]/g, "");
  if (!/^\d{15}$/.test(digits) || /^(.)\1+$/.test(digits)) return null;
  const sum = [...digits].reduce((n, digit, i) => {
    const v = Number(digit) * (i % 2 ? 2 : 1);
    return n + (v > 9 ? v - 9 : v);
  }, 0);
  return sum % 10 === 0 ? digits : null;
}
