// Security headers. The build writes TOOL_HEADERS into dist/_headers for the
// static pages; the Worker sets APP_HEADERS on the study app's shell.
//
// The tool's list is short because a visitor's key is in the page. A PDF can
// hide instructions that make an AI write a link to a stranger's server. With
// this list the browser refuses to load anything from anywhere else, so there
// is no address a key could be sent to.

/** Addresses that belong to the study library. */
export const LIBRARY = ["login", "register", "forgot-password", "reset-password", "status", "dashboard", "subjects", "topics", "quizzes", "review", "documents", "settings"];

const AI_COMPANIES = [
  "https://api.groq.com",
  "https://openrouter.ai",
  "https://generativelanguage.googleapis.com",
  "https://api.openai.com",
  "https://api.deepseek.com",
  "https://api.x.ai",
];

const COMMON = {
  // For a year, a browser that has been here refuses to load the site without encryption.
  "Strict-Transport-Security": "max-age=31536000",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

const csp = (rules: Record<string, string>) =>
  Object.entries(rules)
    .map(([name, value]) => `${name} ${value}`)
    .join("; ");

export const TOOL_HEADERS: Record<string, string> = {
  ...COMMON,
  "Content-Security-Policy": csp({
    "default-src": "'none'",
    // pdf.js decodes some images with WebAssembly. Speculation rules only name
    // pages to load early; they can't run code. The last one is Cloudflare's visit
    // counter. Cloudflare serves the whole site already, so it's nobody new, and
    // it can only report back to our own address.
    "script-src": "'self' 'wasm-unsafe-eval' 'inline-speculation-rules' https://static.cloudflareinsights.com",
    "worker-src": "'self'",
    "style-src": "'self' 'unsafe-inline'",
    "font-src": "'self' data:",
    "img-src": "'self' blob: data:",
    "connect-src": ["'self'", ...AI_COMPANIES].join(" "),
    "manifest-src": "'self'",
    "base-uri": "'none'",
    "form-action": "'self'",
    "frame-ancestors": "'none'",
  }),
};

/** Tells Cloudflare not to put its visit counter in a page. Our rules would block it
 *  there anyway, with an error in the browser's log each time. */
export const UNTOUCHED = "no-cache, no-transform";

/** /connect has a sign-in code in its address for a moment, so nothing from
 *  outside runs there. The browser applies both this policy and the one above. */
export const CONNECT_POLICY = "script-src 'self'";

/** The study app also talks to its own backend, Google sign-in and YouTube.
 *  The build narrows "https:" to the one backend it was built for, with a
 *  second policy inside app.html. The browser applies both. */
export const APP_HEADERS: Record<string, string> = {
  ...COMMON,
  "Cache-Control": UNTOUCHED,
  "Content-Security-Policy": csp({
    "default-src": "'self'",
    "script-src": "'self' 'wasm-unsafe-eval' https://accounts.google.com/gsi/client",
    "worker-src": "'self'",
    "style-src": "'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
    "font-src": "'self' data:",
    "img-src": "'self' blob: data:",
    "connect-src": "'self' https: http://127.0.0.1:8000",
    "frame-src": "https://accounts.google.com/gsi/ https://www.youtube.com",
    "object-src": "'none'",
    "base-uri": "'none'",
    "form-action": "'self'",
    "frame-ancestors": "'none'",
  }),
};
