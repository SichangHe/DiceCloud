// True when the client runs without any backend (e.g. hosted on GitHub Pages).
// Data lives in local collections persisted to the browser, and methods and
// character computation run in the browser instead of on a server.
const STATIC_MODE = !!(Meteor.isClient && Meteor.settings?.public?.staticMode);
export default STATIC_MODE;

// Whether code that normally only runs on the server should run here.
export const RUNS_SERVER_CODE = Meteor.isServer || STATIC_MODE;
