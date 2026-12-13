import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system/legacy';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { Colors, Radius } from '@/lib/theme';

const RNWebView = WebView as unknown as React.ComponentType<any>;

const PDFJS_CACHE_DIR = `${FileSystem.documentDirectory ?? ''}nelearn/pdfjs/`;
const PDFJS_LOCAL_PATH = `${PDFJS_CACHE_DIR}pdf.min.js`;
const PDFJS_WORKER_PATH = `${PDFJS_CACHE_DIR}pdf.worker.min.js`;
const PDFJS_VIEWER_PATH = `${PDFJS_CACHE_DIR}viewer.html`;

const PDFJS_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
const PDFJS_WORKER_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

async function ensurePdfJsAssets(): Promise<string | null> {
  try {
    await FileSystem.makeDirectoryAsync(PDFJS_CACHE_DIR, { intermediates: true });

    const [jsInfo, workerInfo] = await Promise.all([
      FileSystem.getInfoAsync(PDFJS_LOCAL_PATH),
      FileSystem.getInfoAsync(PDFJS_WORKER_PATH),
    ]);

    if (!jsInfo.exists) {
      const res = await FileSystem.downloadAsync(PDFJS_CDN, PDFJS_LOCAL_PATH);
      if (res.status < 200 || res.status >= 300) return null;
    }

    if (!workerInfo.exists) {
      const res = await FileSystem.downloadAsync(PDFJS_WORKER_CDN, PDFJS_WORKER_PATH);
      if (res.status < 200 || res.status >= 300) return null;
    }

    const viewerHtml = `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=4.0, user-scalable=yes" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; background: #262626; overflow: auto; }
    body { display: flex; flex-direction: column; align-items: center; padding: 10px 6px 24px; }
    canvas { background: #fff; box-shadow: 0 2px 10px rgba(0,0,0,0.45); max-width: 100%; height: auto !important; border-radius: 4px; }
    #msg { color: #eee; font-family: sans-serif; margin-top: 40px; font-size: 14px; text-align: center; }
  </style>
  <script src="./pdf.min.js"></script>
</head>
<body>
  <div id="msg">جاري فتح الملف...</div>
  <canvas id="pdf-canvas" style="display:none;"></canvas>
  <script>
    (function() {
      var chunks = [];
      var pdfDoc = null;
      var currentPage = 1;
      var currentZoom = 1.0;
      var canvas = document.getElementById('pdf-canvas');
      var ctx = canvas.getContext('2d');
      var msg = document.getElementById('msg');

      function post(obj) {
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify(obj));
        }
      }

      async function render(num, zoom) {
        if (!pdfDoc) return;
        currentPage = Math.min(Math.max(1, num), pdfDoc.numPages);
        if (zoom) currentZoom = zoom;
        try {
          var p = await pdfDoc.getPage(currentPage);
          var baseVp = p.getViewport({ scale: 1 });
          var containerW = Math.max(280, (document.documentElement.clientWidth || window.innerWidth) - 16);
          var fitScale = containerW / baseVp.width;
          var dpr = Math.min(window.devicePixelRatio || 1, 2);
          var viewport = p.getViewport({ scale: fitScale * currentZoom * dpr });

          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.style.width = Math.round(viewport.width / dpr) + 'px';
          canvas.style.height = Math.round(viewport.height / dpr) + 'px';
          canvas.style.display = 'block';
          msg.style.display = 'none';

          await p.render({ canvasContext: ctx, viewport: viewport }).promise;
          post({ type: 'page', page: currentPage, total: pdfDoc.numPages });
        } catch (err) {
          msg.style.display = 'block';
          msg.textContent = 'Render error: ' + (err && err.message ? err.message : err);
          post({ type: 'error', error: String(err) });
        }
      }

      window.pushPdfChunk = function(c) {
        chunks.push(c);
      };

      window.openPdfFromChunks = function(startPage) {
        try {
          currentPage = Math.max(1, startPage || 1);
          var b64 = chunks.join('');
          chunks = [];
          var raw = atob(b64);
          var bytes = new Uint8Array(raw.length);
          for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);

          if (typeof pdfjsLib === 'undefined') {
            throw new Error('PDF.js failed to load');
          }
          pdfjsLib.GlobalWorkerOptions.workerSrc = './pdf.worker.min.js';
          pdfjsLib.getDocument({ data: bytes }).promise
            .then(function(doc) {
              pdfDoc = doc;
              render(currentPage, currentZoom);
            })
            .catch(function(err) {
              msg.textContent = 'Error: ' + (err && err.message ? err.message : err);
              post({ type: 'error', error: String(err) });
            });
        } catch (err) {
          msg.textContent = 'Error: ' + (err && err.message ? err.message : err);
          post({ type: 'error', error: String(err) });
        }
      };

      window.goPage = function(n) { render(n, currentZoom); };
      window.setZoom = function(z) { render(currentPage, z); };

      post({ type: 'ready' });
    })();
  </script>
</body>
</html>`;

    await FileSystem.writeAsStringAsync(PDFJS_VIEWER_PATH, viewerHtml, {
      encoding: FileSystem.EncodingType.UTF8,
    });
    return PDFJS_VIEWER_PATH;
  } catch {
    return null;
  }
}

interface OfflinePdfViewerProps {
  localUri: string;
  initialPage?: number;
  fullScreen?: boolean;
  onPageChange?: (page: number, totalPages: number) => void;
  onOpenExternal?: () => void;
}

export function OfflinePdfViewer({
  localUri,
  initialPage = 1,
  fullScreen = false,
  onPageChange,
  onOpenExternal,
}: OfflinePdfViewerProps) {
  const webRef = useRef<WebView>(null);
  const initialPageRef = useRef(Math.max(1, initialPage));
  const pdfBase64Ref = useRef<string | null>(null);

  const [viewerUri, setViewerUri] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(Math.max(1, initialPage));
  const [totalPages, setTotalPages] = useState(0);
  const [zoom, setZoom] = useState(1.0);

  useEffect(() => {
    let active = true;
    pdfBase64Ref.current = null;
    setViewerUri(null);
    setError(null);

    (async () => {
      try {
        const [b64, htmlUri] = await Promise.all([
          FileSystem.readAsStringAsync(localUri, { encoding: FileSystem.EncodingType.Base64 }),
          ensurePdfJsAssets(),
        ]);
        if (!active) return;

        if (!htmlUri) {
          setError('PDF renderer needs one-time internet download; use external viewer below.');
          return;
        }

        pdfBase64Ref.current = b64;
        setViewerUri(htmlUri);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load PDF');
      }
    })();

    return () => {
      active = false;
    };
  }, [localUri]);

  function sendPdfToWebView() {
    const b64 = pdfBase64Ref.current;
    if (!b64 || !webRef.current) return;
    const chunkSize = 262144;
    for (let i = 0; i < b64.length; i += chunkSize) {
      const slice = b64.slice(i, i + chunkSize);
      webRef.current.injectJavaScript(`window.pushPdfChunk(${JSON.stringify(slice)}); true;`);
    }
    webRef.current.injectJavaScript(
      `window.openPdfFromChunks(${initialPageRef.current}); true;`,
    );
  }

  function changePage(next: number) {
    if (totalPages <= 0) return;
    const clamped = Math.min(Math.max(1, next), totalPages);
    setPage(clamped);
    webRef.current?.injectJavaScript(`window.goPage && window.goPage(${clamped}); true;`);
  }

  function changeZoom(delta: number) {
    const next = Math.min(2.6, Math.max(0.8, Number((zoom + delta).toFixed(2))));
    setZoom(next);
    webRef.current?.injectJavaScript(`window.setZoom && window.setZoom(${next}); true;`);
  }

  if (error) {
    return (
      <View style={styles.fallbackBox}>
        <Ionicons name="document-text-outline" size={44} color={Colors.brand} />
        <Text style={styles.fallbackText}>{error}</Text>
        {onOpenExternal && (
          <Pressable style={styles.extBtn} onPress={onOpenExternal}>
            <Ionicons name="open-outline" size={18} color="#fff" />
            <Text style={styles.extBtnText}>Open Externally</Text>
          </Pressable>
        )}
      </View>
    );
  }

  if (!viewerUri) {
    return (
      <View style={styles.loaderBox}>
        <ActivityIndicator size="large" color={Colors.brand} />
      </View>
    );
  }

  return (
    <View style={[styles.container, fullScreen && styles.containerFull]}>
      {/* Toolbar */}
      <View style={styles.toolbar}>
        <View style={styles.toolGroup}>
          <Pressable
            style={[styles.toolBtn, page <= 1 && { opacity: 0.4 }]}
            onPress={() => changePage(page - 1)}
            disabled={page <= 1}
          >
            <Ionicons name="chevron-back" size={20} color="#fff" />
          </Pressable>
          <Text style={styles.pageLabel}>
            {totalPages > 0 ? `${page} / ${totalPages}` : '...'}
          </Text>
          <Pressable
            style={[styles.toolBtn, totalPages > 0 && page >= totalPages && { opacity: 0.4 }]}
            onPress={() => changePage(page + 1)}
            disabled={totalPages > 0 && page >= totalPages}
          >
            <Ionicons name="chevron-forward" size={20} color="#fff" />
          </Pressable>
        </View>

        <View style={styles.toolGroup}>
          <Pressable style={styles.toolBtn} onPress={() => changeZoom(-0.25)}>
            <Ionicons name="remove" size={18} color="#fff" />
          </Pressable>
          <Pressable style={styles.toolBtn} onPress={() => changeZoom(0.25)}>
            <Ionicons name="add" size={18} color="#fff" />
          </Pressable>
          {onOpenExternal && (
            <Pressable style={styles.toolBtn} onPress={onOpenExternal}>
              <Ionicons name="open-outline" size={18} color={Colors.goldLight} />
            </Pressable>
          )}
        </View>
      </View>

      {/* PDF Canvas WebView */}
      <RNWebView
        ref={webRef}
        originWhitelist={['*']}
        source={{ uri: viewerUri }}
        allowingReadAccessToURL={PDFJS_CACHE_DIR}
        allowFileAccess
        allowFileAccessFromFileURLs
        allowUniversalAccessFromFileURLs
        style={styles.webview}
        javaScriptEnabled
        domStorageEnabled
        onError={(e: any) => setError(e?.nativeEvent?.description ?? 'WebView failed to load')}
        onMessage={(e: WebViewMessageEvent) => {
          try {
            const msg = JSON.parse(e.nativeEvent.data);
            if (msg.type === 'ready') {
              sendPdfToWebView();
            } else if (msg.type === 'page') {
              setPage(msg.page);
              setTotalPages(msg.total);
              onPageChange?.(msg.page, msg.total);
            } else if (msg.type === 'error') {
              setError(msg.error);
            }
          } catch {
            // ignore
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: 520,
    borderRadius: Radius.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: '#262626',
  },
  containerFull: {
    flex: 1,
    height: undefined,
    borderRadius: 0,
    borderWidth: 0,
  },
  toolbar: {
    height: 44,
    backgroundColor: Colors.primary,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 2,
    borderBottomColor: Colors.gold,
  },
  toolGroup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  toolBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.12)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  pageLabel: { color: '#fff', fontSize: 13, fontWeight: '700', minWidth: 52, textAlign: 'center' },
  webview: { flex: 1, backgroundColor: '#262626' },
  loaderBox: {
    height: 360,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  fallbackBox: {
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    padding: 24,
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  fallbackText: { fontSize: 13, color: Colors.textSecondary, textAlign: 'center' },
  extBtn: {
    flexDirection: 'row',
    backgroundColor: Colors.brand,
    paddingHorizontal: 18,
    height: 42,
    borderRadius: Radius.md,
    alignItems: 'center',
    gap: 8,
  },
  extBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
