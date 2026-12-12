// Same app, two flavors. APP_VARIANT=staging (set by the "staging" build profile in eas.json) makes a separate
// "CareVoy Staging" app that installs next to the real one and can never overwrite it.
module.exports = ({ config }) => {
  if (process.env.APP_VARIANT !== 'staging') return config;
  return {
    ...config,
    name: 'CareVoy Staging',
    scheme: 'carevoystaging',
    ios: { ...config.ios, bundleIdentifier: 'co.carevoy.app.staging' },
    android: { ...config.android, package: 'co.carevoy.app.staging' },
  };
};
