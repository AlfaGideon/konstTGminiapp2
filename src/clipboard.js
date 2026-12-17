// Native Android/iOS uses the OS clipboard; the browser path keeps a fallback
// for WebViews or contexts where navigator.clipboard is unavailable.
export async function copyMessageText(text, {isNative, nativeClipboard, browserClipboard, documentRef}) {
  if (typeof text !== 'string' || !text.length) throw new Error('В сообщении нет текста для копирования');
  if (isNative()) {
    await nativeClipboard.write({string:text});
    return;
  }
  if (browserClipboard?.writeText) {
    try { await browserClipboard.writeText(text); return; } catch { /* Try the fallback below. */ }
  }
  if (!documentRef?.body || typeof documentRef.execCommand !== 'function') throw new Error('Буфер обмена недоступен');
  const input = documentRef.createElement('textarea');
  input.value = text;
  input.setAttribute('readonly', '');
  input.style.cssText = 'position:fixed;left:-10000px;top:0;opacity:0';
  documentRef.body.appendChild(input);
  try {
    input.focus(); input.select(); input.setSelectionRange(0, input.value.length);
    if (!documentRef.execCommand('copy')) throw new Error('Браузер не разрешил копирование');
  } finally {
    input.remove();
  }
}
