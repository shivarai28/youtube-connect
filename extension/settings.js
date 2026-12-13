globalThis.YTConnectSettings = {
  serverUrl(value) {
    const input = typeof value === 'string' ? value.trim() : '';
    if (!input) throw new Error('Enter the server address.');
    const url = new URL(input.includes('://') ? input : 'http://' + input);
    if (!['http:', 'https:'].includes(url.protocol) || url.pathname !== '/' ||
      url.username || url.password || url.search || url.hash) {
      throw new Error('Enter a server address such as http://192.168.1.10:3000.');
    }
    return url;
  },
  permission(url) {
    return url.protocol + '//' + url.hostname + '/*';
  },
};
