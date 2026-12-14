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

// In side panel mode, clicking the sheet outside the panel closes it, unless
// the click itself opened something
if (window) {
  let topAtPress;
  let pressTarget;
  const KEEP_OPEN = '.dialog-stack, .v-menu__content, .v-dialog__content, .v-snack, .v-navigation-drawer, .log-bubble';
  const topId = () => {
    const dialogs = store.state.dialogStack.dialogs;
    return dialogs[dialogs.length - 1]?._id;
  };
  window.addEventListener('mousedown', event => {
    topAtPress = topId();
    pressTarget = event.target;
  }, true);
  window.addEventListener('click', event => {
    const state = store.state.dialogStack;
    if (!state.sidePanel || !state.dialogs.length) return;
    const target = event.target;
    if (!(target instanceof Element) || !target.isConnected) return;
    if (target.closest(KEEP_OPEN)) return;
    // A drag that started inside, e.g. moving the log, isn't a click outside
    if (pressTarget instanceof Element && pressTarget.closest(KEEP_OPEN)) return;
    if (topId() !== topAtPress) return;
    const top = state.dialogs[state.dialogs.length - 1];
    if (top?.data?.noBackdropClose) return;
    store.dispatch('popDialogStack');
  });
}
