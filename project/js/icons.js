/* =====================================================
   SabzLearn — SVG icon sprite (single source for every page)
   Injected once; icons are used as <svg class="ic"><use href="#i-name"/></svg>
   ===================================================== */
(function () {
  "use strict";
  if (document.getElementById("sabz-sprite")) return;
  var SPRITE =
    '<symbol id="i-bell" viewBox="0 0 24 24"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></symbol>' +
    '<symbol id="i-cart" viewBox="0 0 24 24"><circle cx="9" cy="21" r="1.4"/><circle cx="19" cy="21" r="1.4"/><path d="M2.5 3h2l2.4 12.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L22 7H6"/></symbol>' +
    '<symbol id="i-chev" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></symbol>' +
    '<symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></symbol>' +
    '<symbol id="i-grid" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="3.5"/></symbol>' +
    '<symbol id="i-book" viewBox="0 0 24 24"><path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7z"/></symbol>' +
    '<symbol id="i-bulb" viewBox="0 0 24 24"><path d="M9 18h6M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.4 1 2.3h6c0-.9.4-1.8 1-2.3A7 7 0 0 0 12 2z"/></symbol>' +
    '<symbol id="i-star" viewBox="0 0 24 24"><path fill="#ffbf0a" stroke="none" d="M12 2l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.2l-6.1 3.4 1.4-6.8L2.2 9.1l6.9-.8z"/><path fill="none" stroke="#d99a00" stroke-width="1.4" d="M12 5.5l1.7 3.7 4 .5-3 2.7.9 4-3.6-2-3.6 2 .9-4-3-2.7 4-.5z"/></symbol>' +
    '<symbol id="i-star-f" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M12 2l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.2l-6.1 3.4 1.4-6.8L2.2 9.1l6.9-.8z"/></symbol>' +
    '<symbol id="i-user" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/></symbol>' +
    '<symbol id="i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></symbol>' +
    '<symbol id="i-arrow-l" viewBox="0 0 24 24"><path d="M19 12H5"/><path d="M11 18l-6-6 6-6"/></symbol>' +
    '<symbol id="i-arrow-r" viewBox="0 0 24 24"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></symbol>' +
    '<symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></symbol>' +
    '<symbol id="i-c" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M10 9.5a3 3 0 1 0 0 5"/><path d="M21 17c-1.5 2.5-4 3.5-6.5 3"/></symbol>' +
    '<symbol id="i-tg" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M21.9 4.6 18.8 19c-.2 1-.8 1.2-1.7.8l-4.6-3.4-2.2 2.1c-.3.3-.5.5-1 .5l.3-4.7L18.2 6.6c.4-.3-.1-.5-.6-.2L7.1 13.1l-4.5-1.4c-1-.3-1-1 .2-1.4L20.6 3.2c.8-.3 1.5.2 1.3 1.4z"/></symbol>' +
    '<symbol id="i-ig" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r="1.1" fill="currentColor" stroke="none"/></symbol>' +
    '<symbol id="i-in" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M4.98 3.5a2.5 2.5 0 1 1-.02 5 2.5 2.5 0 0 1 .02-5zM3 9h4v12H3zM9 9h3.8v1.7h.1c.5-1 1.8-2 3.7-2 4 0 4.7 2.6 4.7 6V21h-4v-5.6c0-1.3 0-3-1.9-3s-2.2 1.4-2.2 2.9V21H9z"/></symbol>' +
    '<symbol id="i-x" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></symbol>' +
    '<symbol id="i-trash" viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></symbol>' +
    '<symbol id="i-check" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M8.5 12.2l2.4 2.4 4.6-5"/></symbol>' +
    '<symbol id="i-alert" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><path d="M12 16h.01"/></symbol>' +
    '<symbol id="i-info" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/></symbol>' +
    '<symbol id="i-out" viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/></symbol>' +
    '<symbol id="i-box" viewBox="0 0 24 24"><path d="M21 8.5v8a2 2 0 0 1-1 1.7l-7 3.9a2 2 0 0 1-2 0l-7-3.9a2 2 0 0 1-1-1.7v-8a2 2 0 0 1 1-1.7l7-3.9a2 2 0 0 1 2 0l7 3.9a2 2 0 0 1 1 1.7z"/><path d="M3.3 7.3L12 12l8.7-4.7"/><path d="M12 22V12"/></symbol>' +
    '<symbol id="i-phone" viewBox="0 0 24 24"><rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M10.5 18.5h3"/></symbol>' +
    '<symbol id="i-lock" viewBox="0 0 24 24"><rect x="4.5" y="10" width="15" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><path d="M12 14v3"/></symbol>' +
    '<symbol id="i-edit" viewBox="0 0 24 24"><path d="M17 3.5a2.1 2.1 0 0 1 3 3L8.5 18l-4 1 1-4z"/></symbol>' +
    '<symbol id="i-tag" viewBox="0 0 24 24"><path d="M20.6 13.4L11 3.8a2 2 0 0 0-1.4-.6H4.2A2 2 0 0 0 2.2 5.2v5.4c0 .5.2 1 .6 1.4l9.6 9.6a2 2 0 0 0 2.8 0l5.4-5.4a2 2 0 0 0 0-2.8z"/><circle cx="7.5" cy="7.5" r="1.3"/></symbol>' +
    '<symbol id="i-card" viewBox="0 0 24 24"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19"/><path d="M6 15h4"/></symbol>' +
    '<symbol id="i-chk" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28"/><path d="M20 33.5l8.5 8.5L45 25"/></symbol>' +
    '<symbol id="i-play" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M10 8.5l6 3.5-6 3.5z" fill="currentColor" stroke="none"/></symbol>' +
    '<symbol id="i-heart" viewBox="0 0 24 24"><path d="M12 20.5s-7.5-4.7-9.5-9C1 8 2.6 4.5 6.1 4.5c2.2 0 3.7 1.2 4.4 2.4h3c.7-1.2 2.2-2.4 4.4-2.4 3.5 0 5.1 3.5 3.6 7-2 4.3-9.5 9-9.5 9z"/></symbol>' +
    '<symbol id="i-heart-f" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M12 20.5s-7.5-4.7-9.5-9C1 8 2.6 4.5 6.1 4.5c2.2 0 3.7 1.2 4.4 2.4h3c.7-1.2 2.2-2.4 4.4-2.4 3.5 0 5.1 3.5 3.6 7-2 4.3-9.5 9-9.5 9z"/></symbol>' +
    '<symbol id="i-doc" viewBox="0 0 24 24"><path d="M6 2.5h8l4 4V21.5H6z"/><path d="M14 2.5v4h4"/><path d="M9 12h6M9 16h6"/></symbol>' +
    '<symbol id="i-filter" viewBox="0 0 24 24"><path d="M3 5h18"/><path d="M6 12h12"/><path d="M10 19h4"/></symbol>' +
    '<symbol id="i-head" viewBox="0 0 24 24"><path d="M4 13a8 8 0 0 1 16 0"/><rect x="2.5" y="13" width="4" height="6" rx="1.8"/><rect x="17.5" y="13" width="4" height="6" rx="1.8"/><path d="M20 19a3.5 3.5 0 0 1-3.5 3H14"/></symbol>' +
    '<symbol id="i-shield" viewBox="0 0 24 24"><path d="M12 2.5l8 3v6.5c0 5-3.4 8.6-8 9.5-4.6-.9-8-4.5-8-9.5V5.5z"/><path d="M8.8 12l2.3 2.3 4.1-4.4"/></symbol>' +
    '<symbol id="i-gear" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.1"/><path d="M19.2 14.6a1.6 1.6 0 0 0 .32 1.76l.06.06a1.9 1.9 0 1 1-2.68 2.68l-.06-.06a1.6 1.6 0 0 0-1.76-.32 1.6 1.6 0 0 0-.97 1.46V21a1.9 1.9 0 1 1-3.8 0v-.06a1.6 1.6 0 0 0-1.04-1.48 1.6 1.6 0 0 0-1.76.32l-.06.06a1.9 1.9 0 1 1-2.68-2.68l.06-.06a1.6 1.6 0 0 0 .32-1.76 1.6 1.6 0 0 0-1.46-.97H3a1.9 1.9 0 1 1 0-3.8h.06a1.6 1.6 0 0 0 1.48-1.04 1.6 1.6 0 0 0-.32-1.76l-.06-.06a1.9 1.9 0 1 1 2.68-2.68l.06.06a1.6 1.6 0 0 0 1.76.32h.02a1.6 1.6 0 0 0 .97-1.46V3a1.9 1.9 0 1 1 3.8 0v.06a1.6 1.6 0 0 0 .97 1.46 1.6 1.6 0 0 0 1.76-.32l.06-.06a1.9 1.9 0 1 1 2.68 2.68l-.06.06a1.6 1.6 0 0 0-.32 1.76v.02a1.6 1.6 0 0 0 1.46.97H21a1.9 1.9 0 1 1 0 3.8h-.06a1.6 1.6 0 0 0-1.46.97z"/></symbol>' +
    '<symbol id="i-eye" viewBox="0 0 24 24"><path d="M2.2 12s3.4-6.3 9.8-6.3S21.8 12 21.8 12s-3.4 6.3-9.8 6.3S2.2 12 2.2 12z"/><circle cx="12" cy="12" r="2.9"/></symbol>' +
    '<symbol id="i-eyeoff" viewBox="0 0 24 24"><path d="M3.5 3.5l17 17"/><path d="M10.3 5.9c.55-.13 1.12-.2 1.7-.2 6.4 0 9.8 6.3 9.8 6.3a17.9 17.9 0 0 1-2.9 3.7M6.3 6.7C3.8 8.4 2.2 12 2.2 12s3.4 6.3 9.8 6.3c1.3 0 2.5-.26 3.6-.68"/><path d="M9.7 9.7a2.9 2.9 0 0 0 4.1 4.1"/></symbol>' +
    '<symbol id="i-home" viewBox="0 0 24 24"><path d="M3.5 10.5L12 3l8.5 7.5"/><path d="M5.5 9.5V21h13V9.5"/></symbol>' +
    '<symbol id="i-share" viewBox="0 0 24 24"><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="6" r="2.6"/><circle cx="18" cy="18" r="2.6"/><path d="M8.3 10.8l7.4-3.6M8.3 13.2l7.4 3.6"/></symbol>' +
    '<symbol id="i-m-front" viewBox="0 0 24 24"><path d="M8.5 7.5 4 12l4.5 4.5"/><path d="M15.5 7.5 20 12l-4.5 4.5"/><path d="M13.2 5.5l-2.4 13"/></symbol>' +
    '<symbol id="i-m-back" viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="7" rx="2"/><rect x="3.5" y="13.5" width="17" height="7" rx="2"/><path d="M7 7h.01M7 17h.01"/></symbol>' +
    '<symbol id="i-m-code" viewBox="0 0 24 24"><rect x="2.8" y="4" width="18.4" height="16" rx="2.5"/><path d="M7 10l3 2.6L7 15.2"/><path d="M12.5 15.5H17"/></symbol>' +
    '<symbol id="i-m-mobile" viewBox="0 0 24 24"><rect x="6.5" y="2.5" width="11" height="19" rx="3"/><path d="M10.5 18.5h3"/></symbol>' +
    '<symbol id="i-m-shield" viewBox="0 0 24 24"><path d="M12 2.5l8 3v6.5c0 5-3.4 8.6-8 9.5-4.6-.9-8-4.5-8-9.5V5.5z"/><path d="M8.8 12l2.3 2.3 4.1-4.4"/></symbol>' +
    '<symbol id="i-m-skill" viewBox="0 0 24 24"><rect x="3" y="7.5" width="18" height="13" rx="2.5"/><path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5"/><path d="M3 12.5c2.8 1.2 5.9 1.8 9 1.8s6.2-.6 9-1.8"/></symbol>' +
    '<symbol id="i-m-pen" viewBox="0 0 24 24"><path d="M12.9 6.6l4.5 4.5L7.5 21l-5 .5.5-5z"/><path d="M14.8 4.7l1.5-1.5a2 2 0 0 1 2.8 0l1.7 1.7a2 2 0 0 1 0 2.8l-1.5 1.5"/></symbol>' +
    '<symbol id="i-m-ai" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2.5"/><rect x="10" y="10" width="4" height="4" rx="1"/><path d="M9.5 3v3M14.5 3v3M9.5 18v3M14.5 18v3M3 9.5h3M3 14.5h3M18 9.5h3M18 14.5h3"/></symbol>' +
    '<symbol id="i-m-os" viewBox="0 0 24 24"><rect x="2.8" y="4" width="18.4" height="12.5" rx="2"/><path d="M9 20.5h6M12 16.5v4"/></symbol>' +
    '<symbol id="i-m-net" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a13.5 13.5 0 0 1 0 18M12 3a13.5 13.5 0 0 0 0 18"/></symbol>' +
    '<symbol id="i-chev-l" viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></symbol>' +
    '<symbol id="i-d-home" viewBox="0 0 24 24"><path d="M4 10.2 12 3l8 7.2V19a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M12 15.6h.01" stroke-width="2.6"/></symbol>' +
    '<symbol id="i-d-bolt" viewBox="0 0 24 24"><path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z"/></symbol>' +
    '<symbol id="i-d-bag" viewBox="0 0 24 24"><path d="M5 10a7 7 0 0 1 14 0v8a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 18z"/><path d="M5 12.8h14"/><path d="M9 6.2c.9-1.8 5.1-1.8 6 0"/></symbol>' +
    '<symbol id="i-d-mail" viewBox="0 0 24 24"><rect x="3" y="4.5" width="18" height="15" rx="3.5"/><path d="M7 9.5l5 3.6 5-3.6"/></symbol>' +
    '<symbol id="i-d-qa" viewBox="0 0 24 24"><path d="M20.5 11.2c0 4-3.8 7.1-8.5 7.1-.9 0-1.8-.1-2.6-.3L5 20l1.2-3.6c-1.5-1.2-2.7-3.1-2.7-5.2 0-4 3.8-7.2 8.5-7.2s8.5 3.2 8.5 7.2z"/><path d="M10.2 9.4a1.9 1.9 0 1 1 2.7 1.7c-.6.3-.9.7-.9 1.3"/><path d="M12 14.8h.01" stroke-width="2.4"/></symbol>' +
    '<symbol id="i-d-cube" viewBox="0 0 24 24"><path d="M12 2.8 20 7.3v9.4l-8 4.5-8-4.5V7.3z"/><path d="M4 7.3l8 4.5 8-4.5M12 11.8v9.4"/></symbol>' +
    '<symbol id="i-d-video" viewBox="0 0 24 24"><rect x="3" y="4.5" width="18" height="15" rx="3.5"/><path d="M10.2 9.2v5.6l4.6-2.8z"/></symbol>' +
    '<symbol id="i-d-bulb" viewBox="0 0 24 24"><path d="M9.5 18h5M10 21.2h4"/><path d="M12 2.8a6.2 6.2 0 0 0-3.6 11.2c.6.5 1.1 1.3 1.1 2h5c0-.7.5-1.5 1.1-2A6.2 6.2 0 0 0 12 2.8z"/><path d="M12 7.2v3"/></symbol>' +
    '<symbol id="i-d-mic" viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.2M8.5 21.2h7"/></symbol>' +
    '<symbol id="i-d-folder" viewBox="0 0 24 24"><path d="M3.5 6.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><path d="M8 14.5h8"/></symbol>' +
    '<symbol id="i-d-chat" viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12z"/><path d="M8.5 10.5h7M8.5 13.5h4.5"/></symbol>' +
    '<symbol id="i-d-percent" viewBox="0 0 24 24"><circle cx="7" cy="7" r="2.6"/><circle cx="17" cy="17" r="2.6"/><path d="M19 5 5 19"/></symbol>' +
    '<symbol id="i-d-list" viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2"/><circle cx="4.5" cy="12" r="1.2"/><circle cx="4.5" cy="18" r="1.2"/></symbol>' +
    '<symbol id="i-d-24" viewBox="0 0 24 24"><path d="M5 3.5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-3.5L12 21l-3.5-3.5H5a2 2 0 0 1-2-2v-10a2 2 0 0 1 2-2z"/><text x="12" y="14.3" font-size="7.5" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none" font-family="Vazirmatn,Arial,sans-serif">24</text></symbol>' +
    '<symbol id="i-moon" viewBox="0 0 24 24"><path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7z"/></symbol>' +
    '<symbol id="i-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></symbol>' +
    '<symbol id="i-menu" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></symbol>' +
    '<symbol id="i-wallet" viewBox="0 0 24 24"><path d="M9 3.5l1.5 2.5h3L15 3.5"/><path d="M8.5 6c-3 2.5-4.5 5-4.5 8a5.5 5.5 0 0 0 5.5 5.5h5A5.5 5.5 0 0 0 20 14c0-3-1.5-5.5-4.5-8z"/><path d="M12 11v6"/><path d="M13.8 12.2c-.4-.6-1.1-.9-1.8-.9-1 0-1.8.5-1.8 1.3s.8 1.1 1.8 1.3 1.8.5 1.8 1.3-.8 1.3-1.8 1.3c-.8 0-1.5-.4-1.9-1"/></symbol>' +
    '<symbol id="i-hourglass" viewBox="0 0 24 24"><path d="M6.5 3h11M6.5 21h11"/><path d="M7.5 3c0 5 4.5 6 4.5 9s-4.5 4-4.5 9M16.5 3c0 5-4.5 6-4.5 9s4.5 4 4.5 9"/></symbol>' +
    '<symbol id="i-copy" viewBox="0 0 24 24"><rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/></symbol>' +
    '<symbol id="i-inbox" viewBox="0 0 24 24"><path d="M3.5 13l2.3-7.2A2 2 0 0 1 7.7 4.5h8.6a2 2 0 0 1 1.9 1.3L20.5 13v4.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><path d="M3.5 13h5l1 2.5h5l1-2.5h5"/></symbol>';

  var box = document.createElement("div");
  box.id = "sabz-sprite";
  box.setAttribute("aria-hidden", "true");
  box.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
  box.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" style="display:none"><defs>' + SPRITE + "</defs></svg>";
  document.body.insertBefore(box, document.body.firstChild);
})();
