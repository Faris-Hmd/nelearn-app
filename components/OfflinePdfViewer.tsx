import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system/legacy';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { useApp } from '@/context/AppContext';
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
    html, body { width: 100%; height: 100%; background: #262626; overflow-y: auto; overflow-x: auto; -webkit-overflow-scrolling: touch; }
    body { padding: 10px 8px 28px; }
    #pages { display: flex; flex-direction: column; align-items: center; gap: 10px; min-width: 100%; }
    .page-wrap { position: relative; background: #333; box-shadow: 0 2px 10px rgba(0,0,0,0.45); border-radius: 4px; overflow: hidden; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .page-wrap canvas { display: block; background: #fff; }
    .page-ph { color: #999; font-family: sans-serif; font-size: 13px; }
    #msg { color: #eee; font-family: sans-serif; margin-top: 40px; font-size: 14px; text-align: center; }
  </style>
  <script src="./pdf.min.js"></script>
</head>
<body>
  <div id="msg">جاري فتح الملف...</div>
  <div id="pages"></div>
  <script>
    (function() {
      var chunks = [];
      var pdfDoc = null;
      var currentPage = 1;
      var currentZoom = 1.0;
      var pagesEl = document.getElementById('pages');
      var msg = document.getElementById('msg');
      var observer = null;
      var renderingSet = new Set();
      var renderedMap = new Map();
      var baseAspect = 1.414;
      var scrollRaf = null;
      var lastPostedPage = 0;

      function post(obj) {
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify(obj));
        }
      }

      function getPageWidth() {
        var containerW = Math.max(280, (document.documentElement.clientWidth || window.innerWidth) - 16);
        return Math.round(containerW * currentZoom);
      }

      function pruneDistantPages(centerPage) {
        if (renderedMap.size <= 16) return;
        var entries = Array.from(renderedMap.keys()).sort(function(a, b) {
          return Math.abs(b - centerPage) - Math.abs(a - centerPage);
        });
        while (renderedMap.size > 12 && entries.length > 0) {
          var far = entries.shift();
          var wrap = renderedMap.get(far);
          if (wrap) {
            wrap.innerHTML = '<span class="page-ph">' + far + '</span>';
          }
          renderedMap.delete(far);
        }
      }

      async function renderPage(num) {
        if (!pdfDoc || renderedMap.has(num) || renderingSet.has(num)) return;
        var wrap = pagesEl.querySelector('.page-wrap[data-page="' + num + '"]');
        if (!wrap) return;
        renderingSet.add(num);
        try {
          var p = await pdfDoc.getPage(num);
          var baseVp = p.getViewport({ scale: 1 });
          var targetW = getPageWidth();
          var fitScale = targetW / baseVp.width;
          var dpr = Math.min(window.devicePixelRatio || 1, 2);
          var viewport = p.getViewport({ scale: fitScale * dpr });

          var cssW = Math.round(viewport.width / dpr);
          var cssH = Math.round(viewport.height / dpr);
          wrap.style.width = cssW + 'px';
          wrap.style.height = cssH + 'px';

          var canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.style.width = cssW + 'px';
          canvas.style.height = cssH + 'px';

          wrap.innerHTML = '';
          wrap.appendChild(canvas);
          var ctx = canvas.getContext('2d');
          await p.render({ canvasContext: ctx, viewport: viewport }).promise;
          renderedMap.set(num, wrap);
          pruneDistantPages(currentPage);
        } catch (err) {
          post({ type: 'error', error: String(err) });
        } finally {
          renderingSet.delete(num);
        }
      }

      function setupPages(startPage) {
        pagesEl.innerHTML = '';
        renderedMap.clear();
        renderingSet.clear();
        if (observer) observer.disconnect();

        var pageW = getPageWidth();
        var estH = Math.round(pageW * baseAspect);

        for (var i = 1; i <= pdfDoc.numPages; i++) {
          var wrap = document.createElement('div');
          wrap.className = 'page-wrap';
          wrap.setAttribute('data-page', String(i));
          wrap.style.width = pageW + 'px';
          wrap.style.height = estH + 'px';
          wrap.innerHTML = '<span class="page-ph">' + i + '</span>';
          pagesEl.appendChild(wrap);
        }

        observer = new IntersectionObserver(function(entries) {
          entries.forEach(function(entry) {
            if (entry.isIntersecting) {
              var n = Number(entry.target.getAttribute('data-page'));
              if (n) renderPage(n);
            }
          });
        }, { root: null, rootMargin: '900px 0px', threshold: 0.01 });

        var wraps = pagesEl.querySelectorAll('.page-wrap');
        wraps.forEach(function(w) { observer.observe(w); });

        msg.style.display = 'none';
        currentPage = Math.min(Math.max(1, startPage || 1), pdfDoc.numPages);
        if (currentPage > 1) {
          var target = pagesEl.querySelector('.page-wrap[data-page="' + currentPage + '"]');
          if (target) target.scrollIntoView({ behavior: 'auto', block: 'start' });
        }
        renderPage(currentPage);
        if (currentPage + 1 <= pdfDoc.numPages) renderPage(currentPage + 1);
        lastPostedPage = currentPage;
        post({ type: 'page', page: currentPage, total: pdfDoc.numPages });
      }

      function updateVisiblePage() {
        if (!pdfDoc) return;
        var midY = window.innerHeight * 0.35;
        var wraps = pagesEl.querySelectorAll('.page-wrap');
        var bestPage = currentPage;
        var bestDist = Infinity;
        for (var i = 0; i < wraps.length; i++) {
          var r = wraps[i].getBoundingClientRect();
          if (r.bottom < 0) continue;
          if (r.top > window.innerHeight) break;
          var dist = Math.abs(r.top - midY);
          if (r.top <= midY && r.bottom >= midY) {
            bestPage = Number(wraps[i].getAttribute('data-page'));
            break;
          }
          if (dist < bestDist) {
            bestDist = dist;
            bestPage = Number(wraps[i].getAttribute('data-page'));
          }
        }
        if (bestPage !== currentPage) {
          currentPage = bestPage;
        }
        if (currentPage !== lastPostedPage) {
          lastPostedPage = currentPage;
          post({ type: 'page', page: currentPage, total: pdfDoc.numPages });
        }
      }

      window.addEventListener('scroll', function() {
        if (scrollRaf) return;
        scrollRaf = requestAnimationFrame(function() {
          scrollRaf = null;
          updateVisiblePage();
        });
      }, { passive: true });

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
            .then(async function(doc) {
              pdfDoc = doc;
              try {
                var p1 = await doc.getPage(1);
                var vp1 = p1.getViewport({ scale: 1 });
                if (vp1.width > 0) baseAspect = vp1.height / vp1.width;
              } catch (e) {}
              setupPages(currentPage);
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

      window.goPage = function(n) {
        if (!pdfDoc) return;
        var clamped = Math.min(Math.max(1, n), pdfDoc.numPages);
        currentPage = clamped;
        lastPostedPage = clamped;
        var target = pagesEl.querySelector('.page-wrap[data-page="' + clamped + '"]');
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        renderPage(clamped);
        post({ type: 'page', page: clamped, total: pdfDoc.numPages });
      };

      window.setZoom = function(z) {
        if (!pdfDoc) return;
        currentZoom = z;
        var keepPage = currentPage;
        setupPages(keepPage);
      };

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
  isFullscreenMode?: boolean;
  onToggleFullscreen?: () => void;
  onPageChange?: (page: number, totalPages: number) => void;
  onOpenExternal?: () => void;
}

export function OfflinePdfViewer({
  localUri,
  initialPage = 1,
  fullScreen = false,
  isFullscreenMode = false,
  onToggleFullscreen,
  onPageChange,
  onOpenExternal,
}: OfflinePdfViewerProps) {
  const { isRTL } = useApp();
  const webRef = useRef<WebView>(null);
  const initialPageRef = useRef(Math.max(1, initialPage));
  const pdfBase64Ref = useRef<string | null>(null);

  const [viewerUri, setViewerUri] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(Math.max(1, initialPage));
  const [totalPages, setTotalPages] = useState(0);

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
            <Ionicons name={isRTL ? 'chevron-forward' : 'chevron-back'} size={20} color="#fff" />
          </Pressable>
          <Text style={styles.pageLabel}>
            {totalPages > 0 ? `${page} / ${totalPages}` : '...'}
          </Text>
          <Pressable
            style={[styles.toolBtn, totalPages > 0 && page >= totalPages && { opacity: 0.4 }]}
            onPress={() => changePage(page + 1)}
            disabled={totalPages > 0 && page >= totalPages}
          >
            <Ionicons name={isRTL ? 'chevron-back' : 'chevron-forward'} size={20} color="#fff" />
          </Pressable>
        </View>

        {(onToggleFullscreen || onOpenExternal) && (
          <View style={styles.toolGroup}>
            {onToggleFullscreen && (
              <Pressable style={styles.toolBtn} onPress={onToggleFullscreen}>
                <Ionicons
                  name={isFullscreenMode ? 'contract-outline' : 'expand-outline'}
                  size={18}
                  color="#fff"
                />
              </Pressable>
            )}
            {onOpenExternal && (
              <Pressable style={styles.toolBtn} onPress={onOpenExternal}>
                <Ionicons name="open-outline" size={18} color={Colors.goldLight} />
              </Pressable>
            )}
          </View>
        )}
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
        nestedScrollEnabled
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
