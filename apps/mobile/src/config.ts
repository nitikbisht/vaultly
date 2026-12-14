// On a physical Android device, set EXPO_PUBLIC_API_URL to your development
// computer's LAN IPv4 address, e.g. http://192.168.1.20:4000/api/v1.
// localhost on the phone points to the phone itself, not your computer.
export const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://192.168.0.179:4000/api/v1";
