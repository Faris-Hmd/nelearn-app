// React Native provides WebSocket natively; Supabase realtime-js only falls back to Node's `ws`.
const RNWebSocket = globalThis.WebSocket;
module.exports = RNWebSocket;
module.exports.WebSocket = RNWebSocket;
module.exports.default = RNWebSocket;
