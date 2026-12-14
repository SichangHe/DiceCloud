import store from '/imports/client/ui/vuexStore';

if (window) {
  window.onpopstate = function (event) {
    let state = event.state;
    let numDialogs = store.state.dialogStack.dialogs.length;
    if (Number.isFinite(state.openDialogs) && numDialogs > state.openDialogs) {
      store.commit('popDialogStackMutation', store.state.dialogStack.currentResult);
    }
  };
}

// Escape closes the top dialog, unless it asks not to be closed casually
if (window) {
  window.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    const dialogs = store.state.dialogStack.dialogs;
    if (!dialogs.length) return;
    // Let open menus and pickers inside the dialog close first
    if (document.querySelector('.v-menu__content.menuable__content__active')) return;
    const top = dialogs[dialogs.length - 1];
    if (top?.data?.noBackdropClose) return;
    store.dispatch('popDialogStack');
  });
}
