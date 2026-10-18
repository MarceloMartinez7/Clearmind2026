// Keep the Google code away from the Supabase Auth callback and URL history.
const calendarParams = new URLSearchParams(window.location.search);
const calendarResult = { code: calendarParams.get('code'), state: calendarParams.get('state'), error: calendarParams.get('error'), received_at: Date.now() };
window.history.replaceState(null, '', '/google-calendar-callback.html');
try { window.sessionStorage.setItem('clearmind:google-calendar:callback', JSON.stringify(calendarResult)); }
catch { /* The dashboard explains that the connection must be retried. */ }
window.location.replace('/psicologa?google_calendar=return');
