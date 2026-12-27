/* Study Space - Android native bridge (Capacitor).
 * Loaded only in the Android build (after assets/capacitor.js and before the app script).
 * In a normal browser this file is not loaded; index.html guards every call with
 * `if (window.StudyNative)` so the page keeps working as a plain web app.
 *
 * What it does:
 *  - keeps the screen awake while the stopwatch or Pomodoro is running
 *  - schedules an exact local notification for the end of a Pomodoro / break
 *  - matches the status/navigation bar icon colour to the in-app theme
 *  - maps the hardware back button: any screen -> Home, Home -> exit
 */
(function () {
  'use strict';

  var C = window.Capacitor;
  var isNative = !!(C && typeof C.isNativePlatform === 'function' && C.isNativePlatform());

  if (!isNative) {
    // Plain browser: harmless no-op implementation.
    window.StudyNative = {
      timers: function () {},
      viewChanged: function () {},
      themeChanged: function () {}
    };
    return;
  }

  var App = C.registerPlugin('App');
  var LocalNotifications = C.registerPlugin('LocalNotifications');
  var SystemBars = C.Plugins.SystemBars;
  var StudySystem = C.registerPlugin('StudySystem');

  var TIMER_NOTIF_ID = 4201;
  var CHANNEL_ID = 'study-timers';

  var currentView = 'home';
  var awake = false;
  var channelReady = false;
  var askedNotificationPermission = false;
  var scheduleGen = 0;
  var scheduledKey = '';

  function swallow(p) {
    return Promise.resolve(p).catch(function () {});
  }

  /* ---------- keep screen on ---------- */
  function setAwake(on) {
    on = !!on;
    if (on === awake) return;
    awake = on;
    swallow(StudySystem.setAwake({ on: on }));
  }

  /* ---------- status / navigation bar icons ---------- */
  function setBarStyle(dark) {
    if (!SystemBars || !SystemBars.setStyle) return;
    // SystemBars.SystemBarsStyle: LIGHT = light background (dark icons), DARK = dark background (light icons)
    swallow(SystemBars.setStyle({ style: dark ? 'DARK' : 'LIGHT' }));
  }

  /* ---------- timer notifications ---------- */
  function ensureChannel() {
    if (channelReady) return Promise.resolve();
    return Promise.resolve(LocalNotifications.createChannel({
      id: CHANNEL_ID,
      name: 'Study timers',
      description: 'Alerts when a Pomodoro or break finishes',
      importance: 4, // HIGH: heads-up banner + sound
      visibility: 1, // public
      vibration: true,
      lights: true,
      lightColor: '#c9a86a'
    })).catch(function () {}).then(function () { channelReady = true; });
  }

  function ensureNotificationPermission() {
    return Promise.resolve(LocalNotifications.checkPermissions()).then(function (p) {
      if (p && p.display === 'granted') return true;
      if (askedNotificationPermission) return false;
      askedNotificationPermission = true;
      return Promise.resolve(LocalNotifications.requestPermissions()).then(function (r) {
        if (r && r.display === 'granted') return true;
        if (typeof window.toast === 'function') {
          window.toast('Notifications are off - timer alerts need notification permission');
        }
        return false;
      });
    }).catch(function () { return false; });
  }

  function notificationFor(s) {
    if (s.mode === 'pomo') {
      return {
        title: 'Round complete',
        body: 'Focus session finished. Time for a break.'
      };
    }
    return {
      title: 'Break over',
      body: 'Back to focus when you are ready.'
    };
  }

  function scheduleTimer(s) {
    var key = s.mode + '|' + s.endAt;
    if (key === scheduledKey) return;
    scheduledKey = key;
    var myGen = ++scheduleGen;

    ensureNotificationPermission().then(function (ok) {
      if (!ok || myGen !== scheduleGen) return;
      // Exact alarms need the 'Alarms & reminders' permission; if it was revoked, fall back to
      // an inexact alarm instead of letting the plugin yank the user into system settings.
      return Promise.resolve(LocalNotifications.checkExactNotificationSetting())
        .catch(function () { return null; })
        .then(function (setting) {
          if (myGen !== scheduleGen) return;
          var exact = !setting || setting.exact_alarm !== 'denied';
          var text = notificationFor(s);
          return ensureChannel().then(function () {
            if (myGen !== scheduleGen) return;
            return LocalNotifications.schedule({
              notifications: [{
                id: TIMER_NOTIF_ID,
                title: text.title,
                body: text.body,
                channelId: CHANNEL_ID,
                smallIcon: 'ic_stat_study',
                iconColor: '#24402f',
                autoCancel: true,
                ongoing: false,
                isExactNotification: exact,
                schedule: { at: new Date(s.endAt), allowWhileIdle: true }
              }]
            });
          });
        });
    }).catch(function (e) {
      scheduledKey = '';
      console.warn('Study Space: could not schedule timer notification', e);
    });
  }

  function cancelTimer() {
    scheduleGen++;
    scheduledKey = '';
    swallow(LocalNotifications.cancel({ notifications: [{ id: TIMER_NOTIF_ID }] }));
  }

  /* ---------- public API used by index.html ---------- */
  window.StudyNative = {
    timers: function (s) {
      setAwake(s.stopwatch || s.pomodoro);
      if (s.pomodoro && s.endAt) {
        scheduleTimer(s);
      } else if (s.ended) {
        // Natural finish: the notification that was scheduled for this exact moment
        // should still be delivered, so leave it alone.
        scheduleGen++;
        scheduledKey = '';
      } else {
        cancelTimer();
      }
    },
    viewChanged: function (v) {
      currentView = v || 'home';
    },
    themeChanged: function (dark) {
      setBarStyle(!!dark);
    }
  };

  /* ---------- hardware back button ---------- */
  swallow(App.addListener('backButton', function () {
    if (currentView && currentView !== 'home') {
      if (typeof window.show === 'function') window.show('home');
    } else {
      swallow(App.exitApp());
    }
  }));

  /* ---------- app foreground/background ---------- */
  swallow(App.addListener('appStateChange', function (state) {
    if (state && state.isActive) {
      // Returning to the app: clear any timer alert still sitting in the notification tray.
      swallow(LocalNotifications.removeAllDeliveredNotifications());
    }
  }));

  // Create the channel up-front so it is listed in the system notification settings.
  swallow(ensureChannel());
})();
