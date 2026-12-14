import Vue from 'vue';
import { clone } from 'lodash';

let dialogStack = {};
dialogStack.dialogs = [];

const dialogStackStore = {
  state: {
    dialogs: [],
    currentResult: null,
    currentReturnElement: null,
    replacingDialog: null,
    // Dialogs show as a single side panel instead of a stack of modals
    sidePanel: false,
    // Panels put aside as tabs, most recent last
    stash: [],
  },
  mutations: {
    setSidePanel(state, value) {
      state.sidePanel = value;
    },
    pushDialogStack(state, { component, data, elementId, callback }) {
      // Generate a new _id so that Vue knows how to shuffle the array
      const _id = Random.id();
      const dialog = { _id, component, data, elementId, callback };
      if (state.sidePanel && state.dialogs.length && !openedFromPanel(elementId)) {
        const top = state.dialogs[state.dialogs.length - 1];
        if (top.component === component && data?._id && top.data?._id === data._id) {
          // Clicking the same thing again closes its panel
          state.dialogs.splice(0, state.dialogs.length);
        } else {
          // Clicking something else on the sheet shows it in the one panel,
          // the previous one stays a click away as a tab
          stashDialog(state, state.dialogs[0]);
          unstash(state, dialog);
          state.dialogs.splice(0, state.dialogs.length, dialog);
        }
        updateHistory();
        return;
      }
      if (state.sidePanel) unstash(state, dialog);
      state.dialogs.push(dialog);
      updateHistory();
    },
    replaceDialog(state, { component, data, elementId, callback }) {
      if (!state.dialogs.length) {
        throw new Meteor.Error('can\'t replace dialog if no dialogs are open');
      }
      let currentDialog = state.dialogs[state.dialogs.length - 1]
      state.replacingDialog = currentDialog._id;
      Vue.set(state.dialogs, state.dialogs.length - 1, {
        _id: Random.id(),
        component,
        data,
        elementId: elementId || currentDialog._id,
        callback: (...args) => {
          callback?.(...args);
          return currentDialog.callback?.(...args);
        },
      });
    },
    openStashed(state, index) {
      const dialog = state.stash[index];
      if (!dialog) return;
      state.stash.splice(index, 1);
      if (state.dialogs.length) stashDialog(state, state.dialogs[0]);
      state.dialogs.splice(0, state.dialogs.length, { ...dialog, _id: Random.id() });
      unstash(state, dialog);
      updateHistory();
    },
    closePanel(state) {
      state.stash.splice(0, state.stash.length);
      state.dialogs.splice(0, state.dialogs.length);
      updateHistory();
    },
    // Close the shown tab, showing the most recent other tab instead
    closeCurrentTab(state) {
      const next = state.stash.pop();
      if (next) state.dialogs.splice(0, state.dialogs.length, { ...next, _id: Random.id() });
      else state.dialogs.splice(0, state.dialogs.length);
      updateHistory();
    },
    removeStashed(state, index) {
      state.stash.splice(index, 1);
    },
    popDialogStackMutation(state, result) {
      // Closing the panel closes its tabs too
      if (state.sidePanel && state.dialogs.length === 1) state.stash.splice(0, state.stash.length);
      const dialog = state.dialogs.pop();
      state.currentResult = null;
      updateHistory();
      if (!dialog) return;
      if (dialog.callback) {
        let returnElementId = dialog.callback(result);
        state.currentReturnElement = returnElementId;
      } else {
        state.currentReturnElement = null;
      }
    },
    setCurrentResult(state, result) {
      state.currentResult = result;
    },
  },
  actions: {
    popDialogStack(context, result) {
      if (history && history.state && history.state.openDialogs) {
        context.commit('setCurrentResult', result);
        history.back();
      } else {
        context.commit('popDialogStackMutation', result);
      }
    },
    popDialogStacks(context, quantity) {
      if (quantity <= 0) return;
      let iterationsLeft = quantity;
      let intervalId = setInterval(() => {
        if (history && history.state && history.state.openDialogs) {
          context.commit('setCurrentResult');
          history.back();
        } else {
          context.commit('popDialogStackMutation');
        }
        iterationsLeft -= 1;
        if (iterationsLeft === 0) {
          clearInterval(intervalId);
        }
      }, 150);
    },
  },
};

export default dialogStackStore;

// Only property panels are worth keeping as tabs
const STASHABLE = new Set(['creature-property-dialog']);
const sameDialog = (a, b) => a.component === b.component && a.data?._id === b.data?._id;

function stashDialog(state, dialog) {
  if (!dialog || !STASHABLE.has(dialog.component) || !dialog.data?._id) return;
  unstash(state, dialog);
  state.stash.push({ component: dialog.component, data: dialog.data, elementId: dialog.elementId });
  if (state.stash.length > 5) state.stash.splice(0, state.stash.length - 5);
}

function unstash(state, dialog) {
  const index = state.stash.findIndex(d => sameDialog(d, dialog));
  if (index !== -1) state.stash.splice(index, 1);
}

// Whether the element that opened a dialog is itself inside a dialog
function openedFromPanel(elementId) {
  if (!elementId || typeof document === 'undefined') return false;
  const els = document.querySelectorAll(`[data-id='${CSS.escape(elementId)}']`);
  return [...els].some(el => el.closest('.dialog-stack'));
}

const updateHistory = function () {
  // history should looks like: [{openDialogs: 0}, {openDialogs: n}] where
  // n is the number of open dialogs

  // If we can't access the history object, give up
  if (!history) return;
  // Make sure that there is a state tracking open dialogs
  // replace the state without bashing it in the process
  if (!history.state || !Number.isFinite(history.state.openDialogs)) {
    let newState = clone(history.state) || {};
    newState.openDialogs = 0;
    history.replaceState(newState, '');
  }

  const numDialogs = dialogStackStore.state.dialogs.length;
  const stateDialogs = history.state.openDialogs;

  // If the number of dialogs and state dialogs are equal, we don't need to do
  // anything
  if (numDialogs === stateDialogs) return;

  if (stateDialogs > 0) {
    // On a dialog count
    if (numDialogs === 0) {
      // but shouldn't be
      history.back();
    } else {
      // but should replace with correct count
      let newState = clone(history.state) || {};
      newState.openDialogs = dialogStackStore.state.dialogs.length;
      history.replaceState(newState, '');
    }
  } else if (numDialogs > 0 && stateDialogs === 0) {
    // On the zero state, push a dialog count
    history.pushState({ openDialogs: numDialogs }, '');
  } else {
    console.warn(
      'History could not be updated correctly, unexpected case',
      { stateDialogs, numDialogs },
    )
  }
};
