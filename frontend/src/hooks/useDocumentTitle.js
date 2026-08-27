import { useEffect } from 'react';

const SITE_NAME = 'Goodwill Drycleaners';

// Sets the browser tab title for the page it's called from — so a bookmarked
// or shared link (an invoice, a tracking page) shows what it actually is
// instead of the same site-wide title every route otherwise shares.
export function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} — ${SITE_NAME}` : SITE_NAME;
  }, [title]);
}
