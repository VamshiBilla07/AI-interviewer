let loading;

export function loadVoiceSdk() {
  if (!loading) {
    loading = import('livekit-client').catch(error => {
      loading = undefined;
      throw new Error('The LiveKit audio client could not load. Try again.', { cause: error });
    });
  }
  return loading;
}
