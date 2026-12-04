/* localStorage 兜底：Android WebView 从 file:// 加载时若存储被禁用，
   自动改用原生 MoyuStore bridge（MainActivity 提供）。 */
(function () {
  try {
    if (window.localStorage) {
      window.localStorage.setItem("__moyu_probe", "1");
      window.localStorage.removeItem("__moyu_probe");
      return;
    }
  } catch (e) { /* 落到原生桥 */ }
  var bridge = window.MoyuStore;
  if (!bridge) return;
  var shim = {
    getItem: function (k) { return bridge.get(k); },
    setItem: function (k, v) { bridge.set(k, String(v)); },
    removeItem: function (k) { bridge.remove(k); },
    clear: function () { bridge.clear(); }
  };
  try {
    Object.defineProperty(window, "localStorage", {value: shim, configurable: true});
  } catch (e) { /* 只读环境：忽略 */ }
})();
