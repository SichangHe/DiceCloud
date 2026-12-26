import { ReactiveVar } from 'meteor/reactive-var';
/**
 * Backend-free mode.
 *
 * Imported before anything else on the client. When `staticMode` is set in the
 * public settings, this:
 *  - makes every Mongo.Collection a local (connection: null) collection,
 *  - replaces the accounts system with a single always-signed-in local user,
 *  - runs Meteor methods in the browser as if they ran on the server,
 *  - turns subscriptions into no-ops (and loads/computes characters locally),
 *  - persists user data in browser storage and loads libraries from static JSON.
 */
import STATIC_MODE from '/imports/constants/STATIC_MODE';
import { Mongo } from 'meteor/mongo';
import { Accounts } from 'meteor/accounts-base';
import { DDP } from 'meteor/ddp-client';
import { DDPCommon } from 'meteor/ddp-common';

export const LOCAL_USER_ID = 'localUser00000001';

if (STATIC_MODE) {
  // Stop trying to reach a server that does not exist
  Meteor.disconnect();

  // Every collection is local
  const OriginalCollection = Mongo.Collection;
  const LocalCollection = function Collection(name, options) {
    return OriginalCollection.call(this, name, { ...options, connection: null });
  };
  LocalCollection.prototype = OriginalCollection.prototype;
  Object.setPrototypeOf(LocalCollection, OriginalCollection);
  Mongo.Collection = LocalCollection;

  // A single local user who is always signed in
  const users = new Mongo.Collection('users');
  Meteor.users = users;
  Accounts.users = users;
  Meteor.userId = () => LOCAL_USER_ID;
  Accounts.userId = () => LOCAL_USER_ID;
  Meteor.user = (options) => users.findOne(LOCAL_USER_ID, options);
  Accounts.user = Meteor.user;
  Meteor.loggingIn = () => false;
  Meteor.loggingOut = () => false;
  Meteor.logout = (cb) => cb && cb();

  // Run methods locally, as the server would
  const connection = Meteor.connection;
  const apply = function (name, args, options, callback) {
    if (typeof options === 'function') {
      callback = options;
      options = {};
    }
    const handler = connection._methodHandlers[name];
    const invocation = new DDPCommon.MethodInvocation({
      isSimulation: false,
      userId: LOCAL_USER_ID,
      setUserId() { },
      connection: null,
      randomSeed: DDPCommon.makeRpcSeed(),
    });
    let result, error;
    try {
      if (!handler) throw new Meteor.Error(404, `Method '${name}' not found`);
      result = DDP._CurrentMethodInvocation.withValue(
        invocation, () => handler.apply(invocation, EJSON.clone(args || []))
      );
    } catch (e) {
      error = e;
    }
    if (error) console.error(`Method ${name} failed`, error);
    if (result && typeof result.then === 'function') {
      result.then(
        r => callback && callback(undefined, r),
        e => { console.error(`Method ${name} failed`, e); callback && callback(e) },
      );
      if (!callback) return result;
      return;
    }
    if (callback) {
      Meteor.defer(() => callback(error, result));
      return result;
    }
    if (error) throw error;
    return result;
  };
  connection.apply = apply;
  connection.call = function (name, ...args) {
    const callback = typeof args[args.length - 1] === 'function' ? args.pop() : undefined;
    return apply(name, args, {}, callback);
  };
  // ValidatedMethod.callAsync waits for the callback, not for the promise
  connection.applyAsync = function (name, args, options, callback) {
    const promise = new Promise((resolve, reject) => apply(name, args, {}, (e, r) => e ? reject(e) : resolve(r)));
    if (callback) promise.then(result => callback(undefined, result), error => callback(error));
    return promise;
  };
  connection.callAsync = (name, ...args) => connection.applyAsync(name, args);
  Meteor.apply = connection.apply;
  Meteor.call = connection.call;
  Meteor.applyAsync = connection.applyAsync;
  Meteor.callAsync = connection.callAsync;

  // Subscriptions do nothing: all data is already local. A few publications
  // also start server-side behaviour, which is mirrored here.
  const subscribe = function (name, ...args) {
    let callbacks = args[args.length - 1];
    if (typeof callbacks === 'function') callbacks = { onReady: callbacks };
    else if (!callbacks || typeof callbacks !== 'object' || !(callbacks.onReady || callbacks.onStop)) callbacks = {};
    const stopCallbacks = [];
    // Publications can share extra data with the subscriber, e.g. a filter
    const dataVars = {};
    const dataVar = key => dataVars[key] || (dataVars[key] = new ReactiveVar(undefined));
    const handle = {
      data: key => dataVar(key).get(),
      setData: (key, value) => dataVar(key).set(value),
      subscriptionId: Random.id(),
      ready: () => true,
      stop() {
        stopCallbacks.forEach(fn => fn());
        callbacks.onStop && callbacks.onStop();
      },
      onStop(fn) { stopCallbacks.push(fn) },
    };
    try {
      onSubscribe(name, args, handle);
    } catch (e) {
      console.error(`Local subscription ${name} failed`, e);
    }
    if (callbacks.onReady) Meteor.defer(callbacks.onReady);
    return handle;
  };
  connection.subscribe = subscribe;
  Meteor.subscribe = subscribe;
}

let onSubscribe = () => { };
export function setSubscribeHandler(fn) {
  onSubscribe = fn;
}
