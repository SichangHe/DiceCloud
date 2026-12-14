import STATIC_MODE from '/imports/constants/STATIC_MODE';

Meteor.startup(() => {
  // The static site has no service worker to serve
  if (STATIC_MODE) return;
  navigator.serviceWorker.register('/sw.js')
    .then()
    .catch(error => console.log('ServiceWorker registration failed: ', error));
});
