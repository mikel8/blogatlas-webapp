(function () {
  function updateVersion() {
    const version = window.BLOGATLAS_VERSION || 'unknown';
    document.querySelectorAll('[data-blogatlas-version]').forEach((element) => {
      element.textContent = version;
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', updateVersion, { once: true });
  } else {
    updateVersion();
  }
})();
