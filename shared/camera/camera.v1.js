/* Source: DX04L/shared-engines@96ce78ac4deb56688d27636b72a01dedd5862da7:engines/camera/camera.v1.js */
/* Shared camera engine. Hosts own UI, permissions, and storage. */
(function (root) {
  'use strict';

  function createSession(video) {
    let stream;
    let generation = 0;

    function stop() {
      generation++;
      if (stream) stream.getTracks().forEach(track => track.stop());
      stream = null;
      video.pause();
      video.srcObject = null;
    }

    async function start({ facingMode = 'environment' } = {}) {
      stop();
      const request = generation;
      try {
        const media = root.navigator?.mediaDevices;
        if (!media?.getUserMedia) throw new Error('此瀏覽器無法預覽相機');
        const next = await media.getUserMedia({ video: { facingMode: { ideal: facingMode } }, audio: false });
        if (request !== generation) {
          next.getTracks().forEach(track => track.stop());
          return false;
        }
        stream = next;
        video.srcObject = stream;
        await video.play();
        return request === generation;
      } catch (error) {
        if (request !== generation) return false;
        stop();
        throw error;
      }
    }

    function capture({ maxEdge = 1600 } = {}) {
      if (!stream || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
        return Promise.reject(new Error('相機尚未準備好，請稍候再拍'));
      }
      const canvas = video.ownerDocument.createElement('canvas');
      const scale = Math.min(1, maxEdge / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
      return new Promise((resolve, reject) => {
        canvas.toBlob(blob => {
          if (blob) resolve(blob);
          else reject(new Error('無法擷取相片，請再試一次'));
        }, 'image/jpeg', 0.9);
      });
    }

    return { start, stop, capture };
  }

  root.CLCCameraV1 = Object.freeze({ createSession });
})(globalThis);
