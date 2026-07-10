/* Stability Meter -- background service worker. Proxies OpenRouter calls for the content script
   (content scripts can't call cross-origin APIs due to page CORS; the worker can, via host_permissions).
   The API key lives in chrome.storage.local and never touches the page. */

const MODEL = "openai/gpt-4o-mini";

async function llmCall(system, user, maxTokens){
  const { openrouter_key } = await chrome.storage.local.get("openrouter_key");
  if(!openrouter_key) return { error: "no-key" };
  try{
    const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + openrouter_key },
      body: JSON.stringify({ model: MODEL, temperature: 0, max_tokens: maxTokens,
        messages: [{ role: "system", content: system }, { role: "user", content: user }] })
    });
    const j = await r.json();
    if(j.error) return { error: j.error.message || "api error" };
    return { text: (j.choices?.[0]?.message?.content ?? "").trim() };
  }catch(e){
    return { error: String(e && e.message || e) };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if(msg && msg.type === "call"){
    llmCall(msg.system, msg.user, msg.maxTokens || 16).then(sendResponse);
    return true; // keep the message channel open for the async response
  }
});
