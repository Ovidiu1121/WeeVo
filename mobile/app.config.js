// app.json holds the config; this file only adjusts it for the stand-alone "preview" build (eas.json sets
// APP_VARIANT=preview there). The preview app gets its own Android package and name, so it installs next to the
// development build instead of replacing it.
module.exports = ({ config }) => {
  if (process.env.APP_VARIANT !== 'preview') return config;
  return {
    ...config,
    name: 'Group Trip (preview)',
    android: { ...config.android, package: `${config.android.package}.preview` },
  };
};
