// The one question about screen size that scripts ask: is this a phone? Same breakpoint as the
// stylesheets (760px, the Utmark breakpoint). Ask `PHONE.matches`, or listen for 'change'.
export const PHONE = matchMedia('(max-width: 760px)');
