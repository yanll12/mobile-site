const topSwitch = document.querySelector('.top-switch');
const switchIndicator = topSwitch ? topSwitch.querySelector('.switch-indicator') : null;
const variantViewport = document.getElementById('variant-viewport');
const variantTrack = document.getElementById('variant-track');
const variantPanels = variantTrack ? variantTrack.querySelectorAll('.variant-panel') : [];
let activeVariantIndex = 0;

let swipeStartX = 0;
let swipeStartY = 0;
let swipeStartTime = 0;
let swipeAxis = null;
let swipeDeltaX = 0;

function cancelVariantSwipe() {
  if (swipeAxis === 'x') {
    if (variantTrack) {
      variantTrack.classList.remove('is-swiping');
      variantTrack.style.transform = '';
    }
    if (switchIndicator) {
      switchIndicator.classList.remove('is-swiping');
      switchIndicator.style.transform = '';
    }
  }
  swipeAxis = null;
  swipeDeltaX = 0;
}

function setActiveVariant(nextIndex) {
  cancelVariantSwipe();
  const index = Number(nextIndex) === 1 ? 1 : 0;
  const indexStr = String(index);

  if (topSwitch) {
    topSwitch.dataset.active = indexStr;
    const buttons = topSwitch.querySelectorAll('.switch-btn');
    buttons.forEach((btn) => {
      const isActive = Number(btn.dataset.index) === index;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    });
  }

  if (variantTrack) {
    variantTrack.dataset.active = indexStr;
    variantPanels.forEach((panel) => {
      const isActive = Number(panel.dataset.panel) === index;
      panel.classList.toggle('is-active', isActive);
      panel.setAttribute('aria-hidden', String(!isActive));
      panel.querySelectorAll('button').forEach((btn) => {
        btn.tabIndex = isActive ? 0 : -1;
      });
    });
  }

  if (activeVariantIndex === index) return;
  activeVariantIndex = index;

  if (index === 1 && typeof resetPdfZoom === 'function' && isPdfZoomed()) {
    resetPdfZoom(false);
  }

  if (appScroll && appScroll.scrollTop > 0) {
    appScroll.scrollTop = 0;
  }

  if (typeof updateScrollbar === 'function') {
    updateScrollbar(false);
  }
}

if (topSwitch) {
  const buttons = topSwitch.querySelectorAll('.switch-btn');

  buttons.forEach((button) => {
    button.addEventListener('click', () => {
      setActiveVariant(button.dataset.index);
    });
  });
}

// Автоскрывающий скролл на всю высоту страницы и возврат в исходное положение
const appScroll = document.getElementById('app-scroll');
const appContent = document.getElementById('app-content');
const topHeaderEl = document.querySelector('.top-header');
const topActionsEl = document.getElementById('top-actions');
const bottomActionsEl =
  document.getElementById('bottom-actions-1') || document.querySelector('.bottom-actions');
const pageScrollbar = document.getElementById('page-scrollbar');
const pageScrollbarThumb = document.getElementById('page-scrollbar-thumb');

const pdfInput = document.getElementById('pdf-input');
const pdfEmpty = document.getElementById('pdf-empty');
const pdfUploadBtn = document.getElementById('pdf-upload-btn');
const pdfError = document.getElementById('pdf-error');
const pdfViewer = document.getElementById('pdf-viewer');
const pdfBackBtn = document.getElementById('pdf-back-btn');
const pdfStatus = document.getElementById('pdf-status');
const pdfPages = document.getElementById('pdf-pages');
const pdfPagesInner = document.getElementById('pdf-pages-inner');

const MAX_PULL_OFFSET = 140;
const MIN_PDF_ZOOM = 1;
const MAX_PDF_ZOOM = 4;
const DOUBLE_TAP_ZOOM = 2.2;

let scrollbarHideTimer = null;
let wheelReturnTimer = null;
let scrollAnimationFrame = null;
let isDraggingScrollbar = false;
let dragStartY = 0;
let dragStartScrollTop = 0;

let isTouchActive = false;
let touchLastY = 0;
let pullRaw = 0;
let pullOffset = 0;

// Состояние приближения (зума) PDF
let pdfZoom = 1;
let pdfPanX = 0;
let pdfPanY = 0;
let isPinching = false;
let pinchStartDist = 0;
let pinchStartZoom = 1;
let pinchLastCenterX = 0;
let pinchLastCenterY = 0;
let isPanningPdf = false;
let panLastX = 0;
let panLastY = 0;
let isMousePanning = false;
let lastTapTime = 0;
let lastTapX = 0;
let lastTapY = 0;
let lastDoubleTapTime = 0;
let tapStartX = 0;
let tapStartY = 0;
let tapMoved = false;

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function isPdfZoomed() {
  return pdfZoom > 1.01;
}

function getPdfMetrics() {
  if (!pdfPages || !pdfPagesInner) return null;
  const pagesRect = pdfPages.getBoundingClientRect();
  return {
    baseLeft: pagesRect.left + pdfPagesInner.offsetLeft,
    baseTop: pagesRect.top + pdfPagesInner.offsetTop,
    offsetLeft: pdfPagesInner.offsetLeft,
    offsetTop: pdfPagesInner.offsetTop,
    contentW: pdfPagesInner.offsetWidth,
    contentH: pdfPagesInner.offsetHeight,
    viewW: pdfPages.clientWidth,
    viewH: pdfPages.clientHeight,
  };
}

function clampPdfPan(zoom, panX, panY) {
  const m = getPdfMetrics();
  if (!m || zoom <= 1.001) {
    return { x: 0, y: 0 };
  }

  const scaledW = m.contentW * zoom;
  const scaledH = m.contentH * zoom;

  let clampedX;
  if (scaledW <= m.viewW) {
    clampedX = (m.viewW - scaledW) / 2 - m.offsetLeft;
  } else {
    clampedX = clamp(panX, m.viewW - scaledW - m.offsetLeft, -m.offsetLeft);
  }

  let clampedY;
  if (scaledH <= m.viewH) {
    clampedY = (m.viewH - scaledH) / 2 - m.offsetTop;
  } else {
    clampedY = clamp(panY, m.viewH - scaledH - m.offsetTop, -m.offsetTop);
  }

  return { x: clampedX, y: clampedY };
}

function applyPdfTransform(animate = false) {
  if (!pdfPagesInner || !pdfPages) return;
  pdfPagesInner.classList.toggle('is-zoom-animating', animate);

  if (pdfZoom <= 1.001) {
    pdfZoom = 1;
    pdfPanX = 0;
    pdfPanY = 0;
    pdfPagesInner.style.transform = '';
    pdfPages.classList.remove('is-zoomed', 'is-panning');
  } else {
    pdfPagesInner.style.transform = `translate3d(${pdfPanX}px, ${pdfPanY}px, 0) scale(${pdfZoom})`;
    pdfPages.classList.add('is-zoomed');
  }
}

function resetPdfZoom(animate = false) {
  pdfZoom = 1;
  pdfPanX = 0;
  pdfPanY = 0;
  isPinching = false;
  isPanningPdf = false;
  isMousePanning = false;
  applyPdfTransform(animate);
}

function zoomPdfAt(targetZoom, clientX, clientY, animate = false, extraDx = 0, extraDy = 0) {
  const m = getPdfMetrics();
  if (!m) return;

  const newZoom = clamp(targetZoom, MIN_PDF_ZOOM, MAX_PDF_ZOOM);
  if (newZoom <= 1.01) {
    resetPdfZoom(animate);
    return;
  }

  const fx = clientX - m.baseLeft;
  const fy = clientY - m.baseTop;
  const contentX = (fx - pdfPanX) / pdfZoom;
  const contentY = (fy - pdfPanY) / pdfZoom;

  const rawPanX = fx - contentX * newZoom + extraDx;
  const rawPanY = fy - contentY * newZoom + extraDy;
  const clamped = clampPdfPan(newZoom, rawPanX, rawPanY);

  pdfZoom = newZoom;
  pdfPanX = clamped.x;
  pdfPanY = clamped.y;
  applyPdfTransform(animate);
}

function panPdfBy(dx, dy) {
  const m = getPdfMetrics();
  if (!m || !isPdfZoomed()) return;

  const rawPanX = pdfPanX + dx;
  const rawPanY = pdfPanY + dy;
  const clamped = clampPdfPan(pdfZoom, rawPanX, rawPanY);

  const leftoverY = rawPanY - clamped.y;
  pdfPanX = clamped.x;
  pdfPanY = clamped.y;
  applyPdfTransform(false);

  if (Math.abs(leftoverY) > 0.1 && appScroll) {
    appScroll.scrollTop -= leftoverY;
    updateScrollbar(true);
  }
}

function getTouchDistance(t1, t2) {
  return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
}

function getTouchCenter(t1, t2) {
  return {
    x: (t1.clientX + t2.clientX) / 2,
    y: (t1.clientY + t2.clientY) / 2,
  };
}

function applyRubberBand(distance) {
  if (distance === 0) return 0;
  const sign = distance < 0 ? -1 : 1;
  return sign * MAX_PULL_OFFSET * (1 - Math.exp(-Math.abs(distance) / 220));
}

function setPullOffset(value, animate = false) {
  pullOffset = value;
  if (appContent) {
    appContent.classList.toggle('is-bouncing', animate);
    appContent.style.transform = value === 0 ? '' : `translateY(${value}px)`;
  }
  if (topActionsEl) {
    // Верхние 2 кнопки с шапкой едут вниз вместе с контентом, но остаются на месте, когда контент тянут вверх
    const topBarShift = value > 0 ? value : 0;
    topActionsEl.classList.toggle('is-bouncing', animate);
    topActionsEl.style.transform =
      topBarShift === 0 ? 'translate(-50%, 0)' : `translate(-50%, ${topBarShift}px)`;
  }
}

function hideScrollbarLater() {
  clearTimeout(scrollbarHideTimer);
  scrollbarHideTimer = setTimeout(() => {
    if (!isDraggingScrollbar && !isTouchActive && pageScrollbar) {
      pageScrollbar.classList.remove('is-visible');
    }
  }, 850);
}

function updateScrollbar(show = false, animateThumb = false) {
  if (!appScroll || !pageScrollbar || !pageScrollbarThumb) return;

  const maxScroll = Math.max(appScroll.scrollHeight - appScroll.clientHeight, 0);
  const trackHeight = pageScrollbar.clientHeight;
  const thumbHeight = pageScrollbarThumb.offsetHeight;
  const maxThumbTop = Math.max(trackHeight - thumbHeight, 0);

  let ratio = maxScroll > 0 ? appScroll.scrollTop / maxScroll : 0;

  if (pullOffset < 0) {
    ratio = Math.min(1, ratio + (Math.abs(pullOffset) / MAX_PULL_OFFSET) * (1 - ratio));
  } else if (pullOffset > 0) {
    ratio = Math.max(0, ratio - (pullOffset / MAX_PULL_OFFSET) * ratio);
  }

  const thumbTop = ratio * maxThumbTop;
  pageScrollbarThumb.style.transition = animateThumb
    ? 'transform 0.42s cubic-bezier(0.22, 1, 0.36, 1), width 0.15s ease'
    : 'width 0.15s ease';
  pageScrollbarThumb.style.transform = `translateY(${thumbTop}px)`;

  if (show) {
    pageScrollbar.classList.add('is-visible');
    if (!isDraggingScrollbar && !isTouchActive) {
      hideScrollbarLater();
    }
  }
}

function smoothReturnToTop() {
  if (isPdfZoomed() || isPinching) return;

  cancelAnimationFrame(scrollAnimationFrame);
  clearTimeout(wheelReturnTimer);
  pullRaw = 0;

  const hadPull = pullOffset !== 0;
  if (hadPull) {
    setPullOffset(0, true);
  }

  const startTop = appScroll ? appScroll.scrollTop : 0;
  if (startTop <= 0.5) {
    if (appScroll) appScroll.scrollTop = 0;
    updateScrollbar(true, hadPull);
    return;
  }

  const duration = 380;
  const startTime = performance.now();

  function step(now) {
    if (isTouchActive || isDraggingScrollbar || isPdfZoomed() || isPinching) return;
    const progress = Math.min((now - startTime) / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    appScroll.scrollTop = startTop * (1 - eased);
    updateScrollbar(true);

    if (progress < 1) {
      scrollAnimationFrame = requestAnimationFrame(step);
    } else {
      appScroll.scrollTop = 0;
      updateScrollbar(true);
    }
  }

  scrollAnimationFrame = requestAnimationFrame(step);
}

// Жесты приближения и перемещения PDF (pinch-to-zoom, двойной тап, Ctrl+колесо, перетаскивание)
if (pdfPages) {
  pdfPages.addEventListener(
    'touchstart',
    (event) => {
      if (pdfViewer.hidden) return;

      if (event.touches.length === 2) {
        event.preventDefault();
        event.stopPropagation();

        cancelAnimationFrame(scrollAnimationFrame);
        clearTimeout(wheelReturnTimer);
        cancelVariantSwipe();
        isTouchActive = false;
        isPanningPdf = false;
        pullRaw = 0;
        if (pullOffset !== 0) setPullOffset(0, false);

        isPinching = true;
        pinchStartDist = Math.max(getTouchDistance(event.touches[0], event.touches[1]), 1);
        pinchStartZoom = pdfZoom;
        const center = getTouchCenter(event.touches[0], event.touches[1]);
        pinchLastCenterX = center.x;
        pinchLastCenterY = center.y;
        return;
      }

      if (event.touches.length === 1) {
        const touch = event.touches[0];
        tapStartX = touch.clientX;
        tapStartY = touch.clientY;
        tapMoved = false;

        if (isPdfZoomed()) {
          event.stopPropagation();
          isPanningPdf = true;
          panLastX = touch.clientX;
          panLastY = touch.clientY;
          pdfPages.classList.add('is-panning');
        }
      }
    },
    { passive: false }
  );

  pdfPages.addEventListener(
    'touchmove',
    (event) => {
      if (pdfViewer.hidden) return;

      if (isPinching && event.touches.length === 2) {
        event.preventDefault();
        event.stopPropagation();

        const dist = getTouchDistance(event.touches[0], event.touches[1]);
        const center = getTouchCenter(event.touches[0], event.touches[1]);
        const targetZoom = pinchStartZoom * (dist / pinchStartDist);
        const dx = center.x - pinchLastCenterX;
        const dy = center.y - pinchLastCenterY;

        zoomPdfAt(targetZoom, center.x, center.y, false, dx, dy);
        pinchLastCenterX = center.x;
        pinchLastCenterY = center.y;
        return;
      }

      if (event.touches.length === 1) {
        const touch = event.touches[0];
        if (Math.hypot(touch.clientX - tapStartX, touch.clientY - tapStartY) > 10) {
          tapMoved = true;
        }

        if (isPanningPdf && isPdfZoomed()) {
          event.preventDefault();
          event.stopPropagation();
          const dx = touch.clientX - panLastX;
          const dy = touch.clientY - panLastY;
          panLastX = touch.clientX;
          panLastY = touch.clientY;
          panPdfBy(dx, dy);
        }
      }
    },
    { passive: false }
  );

  pdfPages.addEventListener(
    'touchend',
    (event) => {
      if (pdfViewer.hidden) return;

      if (isPinching) {
        event.stopPropagation();
        if (event.touches.length < 2) {
          isPinching = false;
          if (pdfZoom <= 1.03) {
            resetPdfZoom(true);
          } else if (event.touches.length === 1) {
            isPanningPdf = true;
            panLastX = event.touches[0].clientX;
            panLastY = event.touches[0].clientY;
            pdfPages.classList.add('is-panning');
          }
        }
        return;
      }

      if (isPanningPdf) {
        event.stopPropagation();
        if (event.touches.length === 0) {
          isPanningPdf = false;
          pdfPages.classList.remove('is-panning');
        }
      }

      // Двойной тап по PDF приближает / отдаляет
      if (!tapMoved && event.touches.length === 0 && event.changedTouches.length === 1) {
        const touch = event.changedTouches[0];
        const now = Date.now();
        const isCloseTap =
          now - lastTapTime < 300 &&
          Math.hypot(touch.clientX - lastTapX, touch.clientY - lastTapY) < 32;

        if (isCloseTap) {
          event.preventDefault();
          lastTapTime = 0;
          lastDoubleTapTime = now;
          const nextZoom = isPdfZoomed() ? 1 : DOUBLE_TAP_ZOOM;
          zoomPdfAt(nextZoom, touch.clientX, touch.clientY, true);
        } else {
          lastTapTime = now;
          lastTapX = touch.clientX;
          lastTapY = touch.clientY;
        }
      }
    },
    { passive: false }
  );

  pdfPages.addEventListener(
    'touchcancel',
    () => {
      isPinching = false;
      isPanningPdf = false;
      pdfPages.classList.remove('is-panning');
    },
    { passive: true }
  );

  // Двойной клик мышкой на ПК приближает / отдаляет PDF
  pdfPages.addEventListener('dblclick', (event) => {
    if (pdfViewer.hidden) return;
    if (Date.now() - lastDoubleTapTime < 450) return;
    const nextZoom = isPdfZoomed() ? 1 : DOUBLE_TAP_ZOOM;
    zoomPdfAt(nextZoom, event.clientX, event.clientY, true);
  });

  // Ctrl + колесико / щипок на тачпаде для зума PDF
  pdfPages.addEventListener(
    'wheel',
    (event) => {
      if (pdfViewer.hidden) return;

      if (event.ctrlKey) {
        event.preventDefault();
        event.stopPropagation();
        cancelAnimationFrame(scrollAnimationFrame);
        clearTimeout(wheelReturnTimer);

        const factor = Math.exp(-event.deltaY * 0.008);
        zoomPdfAt(pdfZoom * factor, event.clientX, event.clientY, false);
        return;
      }

      if (isPdfZoomed()) {
        event.preventDefault();
        event.stopPropagation();
        panPdfBy(-event.deltaX, -event.deltaY);
      }
    },
    { passive: false }
  );

  // Перетаскивание приближённого PDF мышкой на ПК
  pdfPages.addEventListener('mousedown', (event) => {
    if (pdfViewer.hidden || event.button !== 0 || !isPdfZoomed()) return;
    event.preventDefault();
    isMousePanning = true;
    panLastX = event.clientX;
    panLastY = event.clientY;
    pdfPages.classList.add('is-panning');
  });

  window.addEventListener('mousemove', (event) => {
    if (!isMousePanning) return;
    const dx = event.clientX - panLastX;
    const dy = event.clientY - panLastY;
    panLastX = event.clientX;
    panLastY = event.clientY;
    panPdfBy(dx, dy);
  });

  window.addEventListener('mouseup', () => {
    if (!isMousePanning) return;
    isMousePanning = false;
    pdfPages.classList.remove('is-panning');
  });
}

if (appScroll) {
  appScroll.addEventListener('scroll', () => updateScrollbar(true), { passive: true });

  appScroll.addEventListener(
    'touchstart',
    (event) => {
      if (isPinching || isPdfZoomed() || event.touches.length !== 1) return;
      cancelAnimationFrame(scrollAnimationFrame);
      clearTimeout(wheelReturnTimer);
      cancelVariantSwipe();
      isTouchActive = true;
      const touch = event.touches[0];
      swipeStartX = touch.clientX;
      swipeStartY = touch.clientY;
      swipeStartTime = Date.now();
      swipeAxis = null;
      swipeDeltaX = 0;
      touchLastY = touch.clientY;
      pullRaw = 0;
      if (appContent) appContent.classList.remove('is-bouncing');
      if (topActionsEl) topActionsEl.classList.remove('is-bouncing');
      if (pullOffset !== 0) {
        setPullOffset(0, false);
      }
    },
    { passive: true }
  );

  appScroll.addEventListener(
    'touchmove',
    (event) => {
      if (isPinching || isPdfZoomed() || !isTouchActive || event.touches.length !== 1) return;

      const touch = event.touches[0];
      const totalDx = touch.clientX - swipeStartX;
      const totalDy = touch.clientY - swipeStartY;

      if (swipeAxis === null) {
        if (Math.abs(totalDx) < 8 && Math.abs(totalDy) < 8) {
          touchLastY = touch.clientY;
          return;
        }

        if (Math.abs(totalDx) > Math.abs(totalDy) * 1.15) {
          swipeAxis = 'x';
          if (pullOffset !== 0) {
            pullRaw = 0;
            setPullOffset(0, false);
          }
          if (variantTrack) variantTrack.classList.add('is-swiping');
          if (switchIndicator) switchIndicator.classList.add('is-swiping');
        } else {
          swipeAxis = 'y';
        }
      }

      if (swipeAxis === 'x') {
        event.preventDefault();
        const viewportW =
          (variantViewport && variantViewport.clientWidth) ||
          appScroll.clientWidth ||
          window.innerWidth;

        let effectiveDx = totalDx;
        if ((activeVariantIndex === 0 && totalDx > 0) || (activeVariantIndex === 1 && totalDx < 0)) {
          effectiveDx = clamp(totalDx * 0.25, -52, 52);
        } else if (activeVariantIndex === 0) {
          effectiveDx = clamp(totalDx, -viewportW, 0);
        } else {
          effectiveDx = clamp(totalDx, 0, viewportW);
        }

        swipeDeltaX = effectiveDx;
        const offsetX = -activeVariantIndex * viewportW + effectiveDx;

        if (variantTrack) {
          variantTrack.style.transform = `translate3d(${offsetX}px, 0, 0)`;
        }
        if (switchIndicator && viewportW > 0) {
          const progress = clamp(-offsetX / viewportW, 0, 1);
          switchIndicator.style.transform = `translateX(${progress * 100}%)`;
        }
        return;
      }

      const currentY = touch.clientY;
      const stepY = currentY - touchLastY;
      touchLastY = currentY;

      const maxScroll = Math.max(appScroll.scrollHeight - appScroll.clientHeight, 0);
      const atBottom = appScroll.scrollTop >= maxScroll - 1;
      const atTop = appScroll.scrollTop <= 0;

      if (pullRaw !== 0) {
        event.preventDefault();
        const nextRaw = pullRaw + stepY;
        if ((pullRaw < 0 && nextRaw >= 0) || (pullRaw > 0 && nextRaw <= 0)) {
          pullRaw = 0;
          setPullOffset(0, false);
        } else {
          pullRaw = nextRaw;
          setPullOffset(applyRubberBand(pullRaw), false);
        }
      } else if ((stepY < 0 && atBottom) || (stepY > 0 && atTop)) {
        event.preventDefault();
        pullRaw = stepY;
        setPullOffset(applyRubberBand(pullRaw), false);
      }

      updateScrollbar(true);
    },
    { passive: false }
  );

  const onTouchEnd = () => {
    if (!isTouchActive) return;
    isTouchActive = false;

    if (swipeAxis === 'x') {
      const dx = swipeDeltaX;
      const elapsed = Math.max(Date.now() - swipeStartTime, 1);
      const velocity = dx / elapsed;
      const viewportW =
        (variantViewport && variantViewport.clientWidth) ||
        appScroll.clientWidth ||
        window.innerWidth;

      cancelVariantSwipe();

      if (activeVariantIndex === 0 && (dx < -viewportW * 0.22 || (dx < -30 && velocity < -0.35))) {
        setActiveVariant(1);
      } else if (
        activeVariantIndex === 1 &&
        (dx > viewportW * 0.22 || (dx > 30 && velocity > 0.35))
      ) {
        setActiveVariant(0);
      }
      return;
    }

    swipeAxis = null;
    swipeDeltaX = 0;

    if (isPdfZoomed() || isPinching) return;

    if (pullOffset !== 0 || appScroll.scrollTop > 0) {
      smoothReturnToTop();
    } else if (pageScrollbar && pageScrollbar.classList.contains('is-visible')) {
      hideScrollbarLater();
    }
  };

  appScroll.addEventListener('touchend', onTouchEnd, { passive: true });
  appScroll.addEventListener('touchcancel', onTouchEnd, { passive: true });

  appScroll.addEventListener(
    'wheel',
    (event) => {
      if (event.ctrlKey || isPdfZoomed()) return;

      cancelAnimationFrame(scrollAnimationFrame);
      if (appContent) appContent.classList.remove('is-bouncing');
      if (topActionsEl) topActionsEl.classList.remove('is-bouncing');

      const maxScroll = Math.max(appScroll.scrollHeight - appScroll.clientHeight, 0);
      const dy = event.deltaY;
      const atBottom = appScroll.scrollTop >= maxScroll - 1;
      const atTop = appScroll.scrollTop <= 0;

      if (pullRaw !== 0 || (dy > 0 && atBottom) || (dy < 0 && atTop)) {
        event.preventDefault();
        const nextRaw = Math.max(-420, Math.min(420, pullRaw - dy * 0.65));
        if ((pullRaw < 0 && nextRaw >= 0) || (pullRaw > 0 && nextRaw <= 0)) {
          pullRaw = 0;
          setPullOffset(0, false);
        } else {
          pullRaw = nextRaw;
          setPullOffset(applyRubberBand(pullRaw), false);
        }
      }

      updateScrollbar(true);

      clearTimeout(wheelReturnTimer);
      wheelReturnTimer = setTimeout(() => {
        if (!isTouchActive && !isDraggingScrollbar && !isPdfZoomed()) {
          smoothReturnToTop();
        }
      }, 220);
    },
    { passive: false }
  );
}

if (pageScrollbarThumb && appScroll && pageScrollbar) {
  pageScrollbarThumb.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    cancelAnimationFrame(scrollAnimationFrame);
    clearTimeout(wheelReturnTimer);
    isDraggingScrollbar = true;
    dragStartY = event.clientY;
    dragStartScrollTop = appScroll.scrollTop;
    clearTimeout(scrollbarHideTimer);
    pageScrollbar.classList.add('is-visible');
    pageScrollbarThumb.setPointerCapture(event.pointerId);
  });

  pageScrollbarThumb.addEventListener('pointermove', (event) => {
    if (!isDraggingScrollbar) return;

    const maxScroll = appScroll.scrollHeight - appScroll.clientHeight;
    if (maxScroll <= 0) return;

    const trackHeight = pageScrollbar.clientHeight;
    const thumbHeight = pageScrollbarThumb.offsetHeight;
    const maxThumbTop = Math.max(trackHeight - thumbHeight, 1);

    const deltaY = event.clientY - dragStartY;
    appScroll.scrollTop = dragStartScrollTop + (deltaY / maxThumbTop) * maxScroll;
  });

  const endDrag = (event) => {
    if (!isDraggingScrollbar) return;
    isDraggingScrollbar = false;
    if (pageScrollbarThumb.hasPointerCapture(event.pointerId)) {
      pageScrollbarThumb.releasePointerCapture(event.pointerId);
    }
    smoothReturnToTop();
  };

  pageScrollbarThumb.addEventListener('pointerup', endDrag);
  pageScrollbarThumb.addEventListener('pointercancel', endDrag);
}

function syncTopOffset() {
  const headerH = topHeaderEl ? topHeaderEl.offsetHeight : 54;
  if (topActionsEl) {
    topActionsEl.style.top = `${headerH}px`;
  }
  const actionsH = topActionsEl ? topActionsEl.offsetHeight : 56;
  if (appContent) {
    appContent.style.paddingTop = `${headerH + actionsH}px`;
  }
}

syncTopOffset();

[topHeaderEl, topActionsEl].forEach((el) => {
  if (!el) return;
  el.addEventListener(
    'touchmove',
    (event) => {
      event.preventDefault();
    },
    { passive: false }
  );
});

function getPdfScaleSetting() {
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue('--pdf-scale')
    .trim();
  const parsed = parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0.92;
  return clamp(parsed, 0.3, 1.5);
}

let tab0BottomHeight = bottomActionsEl ? bottomActionsEl.offsetHeight : 160;

function getAvailablePdfSpace() {
  syncTopOffset();
  const pdfScale = getPdfScaleSetting();
  const baseWidth = Math.max(pdfViewer ? pdfViewer.clientWidth : 320, 200);
  const totalH = appScroll ? appScroll.clientHeight : window.innerHeight;
  const headerH = topHeaderEl ? topHeaderEl.offsetHeight : 54;
  const actionsH = topActionsEl ? topActionsEl.offsetHeight : 56;
  if (activeVariantIndex === 0 && bottomActionsEl && bottomActionsEl.offsetHeight > 0) {
    tab0BottomHeight = bottomActionsEl.offsetHeight;
  }
  const bottomH = tab0BottomHeight || 160;
  const baseHeight = Math.max(totalH - headerH - actionsH - bottomH, 180);
  return {
    width: Math.floor(baseWidth * pdfScale),
    height: Math.floor(baseHeight * pdfScale),
  };
}

function refitPdfCanvases() {
  if (!pdfPagesInner || !pdfViewer || pdfViewer.hidden) return;
  const { width: availableWidth, height: availableHeight } = getAvailablePdfSpace();
  const canvases = pdfPagesInner.querySelectorAll('.pdf-page-canvas');

  canvases.forEach((canvas) => {
    const baseW = parseFloat(canvas.dataset.baseWidth);
    const baseH = parseFloat(canvas.dataset.baseHeight);
    if (!baseW || !baseH) return;
    const fitScale = Math.min(availableWidth / baseW, availableHeight / baseH);
    canvas.style.width = `${Math.floor(baseW * fitScale)}px`;
    canvas.style.height = `${Math.floor(baseH * fitScale)}px`;
  });
}

window.addEventListener('resize', () => {
  syncTopOffset();
  refitPdfCanvases();
  if (isPdfZoomed()) {
    const clamped = clampPdfPan(pdfZoom, pdfPanX, pdfPanY);
    pdfPanX = clamped.x;
    pdfPanY = clamped.y;
    applyPdfTransform(false);
  }
  updateScrollbar(false);
});

// Загрузка и отображение PDF на странице
if (window.pdfjsLib) {
  window.pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
}

let renderSessionId = 0;
let currentPdfDoc = null;
let currentObjectUrl = null;
let currentPdfFile = null;

function createShareablePdfFile(source, originalName) {
  const rawName = (originalName || 'document.pdf').trim();
  const safeName = rawName.toLowerCase().endsWith('.pdf') ? rawName : `${rawName}.pdf`;
  return new File([source], safeName, {
    type: 'application/pdf',
    lastModified: Date.now(),
  });
}

function cleanupPdfResources() {
  if (currentPdfDoc) {
    currentPdfDoc.destroy();
    currentPdfDoc = null;
  }
  if (currentObjectUrl) {
    URL.revokeObjectURL(currentObjectUrl);
    currentObjectUrl = null;
  }
}

function openFilePicker() {
  if (!pdfInput) return;
  pdfInput.value = '';
  pdfInput.click();
}

function clearPdf() {
  renderSessionId += 1;
  cancelAnimationFrame(scrollAnimationFrame);
  clearTimeout(wheelReturnTimer);
  pullRaw = 0;
  setPullOffset(0, false);
  resetPdfZoom(false);
  cleanupPdfResources();
  currentPdfFile = null;
  pdfPagesInner.style.width = '';
  pdfPagesInner.style.height = '';
  pdfPagesInner.replaceChildren();
  pdfViewer.hidden = true;
  pdfEmpty.hidden = false;
  pdfError.hidden = true;
  pdfStatus.hidden = true;
  if (pdfInput) pdfInput.value = '';
  if (appScroll) appScroll.scrollTop = 0;
  updateScrollbar(false);
}

function renderFallbackIframe(file) {
  currentObjectUrl = URL.createObjectURL(file);
  const iframe = document.createElement('iframe');
  iframe.className = 'pdf-fallback-frame';
  iframe.title = file.name;
  iframe.src = `${currentObjectUrl}#toolbar=0&navpanes=0&scrollbar=0&view=Fit`;
  pdfPagesInner.style.width = '100%';
  pdfPagesInner.style.height = '100%';
  pdfPagesInner.replaceChildren(iframe);
  pdfStatus.hidden = true;
  updateScrollbar(false);
}

function cropPdfCanvasWhitespace(sourceCanvas) {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  if (w < 10 || h < 10) return sourceCanvas;

  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return sourceCanvas;

  const { data } = ctx.getImageData(0, 0, w, h);
  const threshold = 245;

  function isContentPixel(x, y) {
    const idx = (y * w + x) * 4;
    return (
      data[idx + 3] > 10 &&
      (data[idx] < threshold || data[idx + 1] < threshold || data[idx + 2] < threshold)
    );
  }

  let top = -1;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (isContentPixel(x, y)) {
        top = y;
        break;
      }
    }
    if (top !== -1) break;
  }

  if (top === -1) return sourceCanvas;

  let bottom = top;
  for (let y = h - 1; y >= top; y -= 1) {
    let found = false;
    for (let x = 0; x < w; x += 1) {
      if (isContentPixel(x, y)) {
        bottom = y;
        found = true;
        break;
      }
    }
    if (found) break;
  }

  let left = 0;
  for (let x = 0; x < w; x += 1) {
    let found = false;
    for (let y = top; y <= bottom; y += 1) {
      if (isContentPixel(x, y)) {
        left = x;
        found = true;
        break;
      }
    }
    if (found) break;
  }

  let right = w - 1;
  for (let x = w - 1; x >= left; x -= 1) {
    let found = false;
    for (let y = top; y <= bottom; y += 1) {
      if (isContentPixel(x, y)) {
        right = x;
        found = true;
        break;
      }
    }
    if (found) break;
  }

  const contentW = right - left + 1;
  const contentH = bottom - top + 1;
  if (contentW < 20 || contentH < 20) return sourceCanvas;

  const pad = Math.round(Math.min(contentW, contentH) * 0.012);
  const sx = Math.max(0, left - pad);
  const sy = Math.max(0, top - pad);
  const ex = Math.min(w, right + 1 + pad);
  const ey = Math.min(h, bottom + 1 + pad);
  const cropW = ex - sx;
  const cropH = ey - sy;

  if (cropW >= w * 0.97 && cropH >= h * 0.97) {
    return sourceCanvas;
  }

  const cropped = document.createElement('canvas');
  cropped.width = cropW;
  cropped.height = cropH;
  const croppedCtx = cropped.getContext('2d');
  croppedCtx.drawImage(sourceCanvas, sx, sy, cropW, cropH, 0, 0, cropW, cropH);
  sourceCanvas.width = 0;
  sourceCanvas.height = 0;
  return cropped;
}

async function displayPdf(file) {
  const sessionId = ++renderSessionId;
  cancelAnimationFrame(scrollAnimationFrame);
  clearTimeout(wheelReturnTimer);
  pullRaw = 0;
  setPullOffset(0, false);
  resetPdfZoom(false);
  cleanupPdfResources();
  currentPdfFile =
    file instanceof File && file.type === 'application/pdf'
      ? file
      : createShareablePdfFile(file, file.name);

  pdfError.hidden = true;
  pdfEmpty.hidden = true;
  pdfViewer.hidden = false;
  pdfPagesInner.style.width = '';
  pdfPagesInner.style.height = '';
  pdfPagesInner.replaceChildren();
  if (appScroll) appScroll.scrollTop = 0;
  pdfStatus.textContent = 'Загрузка PDF...';
  pdfStatus.hidden = false;

  // Ждём один кадр, чтобы контейнер получил реальные размеры после снятия hidden
  await new Promise((resolve) => requestAnimationFrame(resolve));
  if (sessionId !== renderSessionId) return;

  if (!window.pdfjsLib) {
    renderFallbackIframe(file);
    return;
  }

  try {
    const arrayBuffer = await file.arrayBuffer();
    if (sessionId !== renderSessionId) return;

    currentPdfFile = createShareablePdfFile(arrayBuffer.slice(0), file.name);

    const pdfDoc = await window.pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    if (sessionId !== renderSessionId) {
      pdfDoc.destroy();
      return;
    }

    currentPdfDoc = pdfDoc;

    const { width: availableWidth, height: availableHeight } = getAvailablePdfSpace();
    const dpr = Math.max(window.devicePixelRatio || 1, 2);

    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum += 1) {
      if (sessionId !== renderSessionId) return;

      const page = await pdfDoc.getPage(pageNum);
      if (sessionId !== renderSessionId) return;

      const baseViewport = page.getViewport({ scale: 1 });
      const maxDim = Math.max(baseViewport.width, baseViewport.height);
      const widthScale = availableWidth / baseViewport.width;
      const renderScale = Math.min(
        Math.max(widthScale * dpr * 1.5, 2.4),
        3400 / maxDim
      );
      const renderViewport = page.getViewport({ scale: renderScale });

      const rawCanvas = document.createElement('canvas');
      rawCanvas.width = Math.floor(renderViewport.width);
      rawCanvas.height = Math.floor(renderViewport.height);

      const rawContext = rawCanvas.getContext('2d', { willReadFrequently: true });

      await page.render({
        canvasContext: rawContext,
        viewport: renderViewport,
      }).promise;

      if (sessionId !== renderSessionId) return;

      // Обрезаем пустые белые поля вокруг документа, чтобы PDF отображался максимально крупно,
      // но полностью помещался между верхней и нижней панелями без перекрытия
      const finalCanvas = cropPdfCanvasWhitespace(rawCanvas);
      const fitScale = Math.min(
        availableWidth / finalCanvas.width,
        availableHeight / finalCanvas.height
      );
      const displayWidth = Math.floor(finalCanvas.width * fitScale);
      const displayHeight = Math.floor(finalCanvas.height * fitScale);

      finalCanvas.className = 'pdf-page-canvas';
      finalCanvas.style.width = `${displayWidth}px`;
      finalCanvas.style.height = `${displayHeight}px`;
      finalCanvas.dataset.baseWidth = String(finalCanvas.width);
      finalCanvas.dataset.baseHeight = String(finalCanvas.height);

      pdfPagesInner.appendChild(finalCanvas);

      if (pageNum === 1) {
        pdfStatus.hidden = true;
      }
      updateScrollbar(false);
    }

    pdfStatus.hidden = true;
    updateScrollbar(false);
  } catch (err) {
    if (sessionId !== renderSessionId) return;
    renderFallbackIframe(file);
  }
}

if (pdfUploadBtn && pdfInput) {
  pdfUploadBtn.addEventListener('click', openFilePicker);
}

if (pdfBackBtn) {
  pdfBackBtn.addEventListener('click', clearPdf);
}

if (pdfInput) {
  pdfInput.addEventListener('change', () => {
    const file = pdfInput.files && pdfInput.files[0];
    if (!file) return;

    const isPdf =
      file.type === 'application/pdf' ||
      file.name.toLowerCase().endsWith('.pdf');

    if (!isPdf) {
      pdfError.textContent = 'Выберите файл в формате PDF';
      pdfError.hidden = false;
      return;
    }

    displayPdf(file);
  });
}

// Загрузка и действия для Кнопки 1 и Кнопки 2
const btn1 = document.getElementById('btn-1');
const btn2Buttons = document.querySelectorAll('.btn-2');
const loadingOverlay = document.getElementById('loading-overlay');
const bottomSheetBackdrop = document.getElementById('bottom-sheet-backdrop');
const bottomSheetClose = document.getElementById('bottom-sheet-close');

const BTN1_LOAD_DURATION = 900;
const BTN2_LOAD_DURATION = 750;
let actionLoadTimer = null;
let isActionLoading = false;
let btn2SkipDelay = false;

function showLoadingOverlay() {
  if (!loadingOverlay) return;
  loadingOverlay.classList.add('is-visible');
  loadingOverlay.setAttribute('aria-hidden', 'false');
}

function hideLoadingOverlay() {
  if (!loadingOverlay) return;
  loadingOverlay.classList.remove('is-visible');
  loadingOverlay.setAttribute('aria-hidden', 'true');
}

function openBottomSheet() {
  if (!bottomSheetBackdrop) return;
  bottomSheetBackdrop.classList.add('is-open');
  bottomSheetBackdrop.setAttribute('aria-hidden', 'false');
}

function closeBottomSheet() {
  if (!bottomSheetBackdrop) return;
  bottomSheetBackdrop.classList.remove('is-open');
  bottomSheetBackdrop.setAttribute('aria-hidden', 'true');
}

function downloadPdfFallback(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name || 'document.pdf';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function triggerPdfShare(file) {
  try {
    const shareData = { files: [file] };
    const supportsShare = typeof navigator.share === 'function';
    const canShareFiles =
      supportsShare &&
      (typeof navigator.canShare !== 'function' || navigator.canShare(shareData));

    if (canShareFiles) {
      await navigator.share(shareData);
      return;
    }

    downloadPdfFallback(file);
  } catch (err) {
    if (err && err.name === 'AbortError') {
      return;
    }
    if (err && err.name === 'NotAllowedError') {
      btn2SkipDelay = true;
      return;
    }
    downloadPdfFallback(file);
  } finally {
    hideLoadingOverlay();
    isActionLoading = false;
  }
}

function startBtn1Flow() {
  if (isActionLoading || !loadingOverlay) return;
  isActionLoading = true;
  showLoadingOverlay();

  clearTimeout(actionLoadTimer);
  actionLoadTimer = setTimeout(() => {
    isActionLoading = false;
    hideLoadingOverlay();
    openBottomSheet();
  }, BTN1_LOAD_DURATION);
}

function startBtn2Flow() {
  if (isActionLoading || !loadingOverlay) return;

  const fileToShare = currentPdfFile;
  if (!fileToShare) {
    if (activeVariantIndex !== 0) {
      setActiveVariant(0);
    }
    if (pdfError) {
      pdfError.textContent = 'Сначала загрузите PDF';
      pdfError.hidden = false;
    }
    return;
  }

  isActionLoading = true;
  showLoadingOverlay();

  if (btn2SkipDelay) {
    triggerPdfShare(fileToShare);
    return;
  }

  clearTimeout(actionLoadTimer);
  actionLoadTimer = setTimeout(() => {
    hideLoadingOverlay();
    triggerPdfShare(fileToShare);
  }, BTN2_LOAD_DURATION);
}

if (btn1) {
  btn1.addEventListener('click', startBtn1Flow);
}

btn2Buttons.forEach((button) => {
  button.addEventListener('click', startBtn2Flow);
});

if (bottomSheetClose) {
  bottomSheetClose.addEventListener('click', closeBottomSheet);
}

if (bottomSheetBackdrop) {
  bottomSheetBackdrop.addEventListener('click', (event) => {
    if (event.target === bottomSheetBackdrop) {
      closeBottomSheet();
    }
  });
}

document.addEventListener('keydown', (event) => {
  if (
    event.key === 'Escape' &&
    bottomSheetBackdrop &&
    bottomSheetBackdrop.classList.contains('is-open')
  ) {
    closeBottomSheet();
  }
});

if (loadingOverlay) {
  loadingOverlay.addEventListener(
    'touchmove',
    (event) => {
      event.preventDefault();
    },
    { passive: false }
  );
}

if (bottomSheetBackdrop) {
  bottomSheetBackdrop.addEventListener(
    'touchmove',
    (event) => {
      if (!event.target.closest('.bottom-sheet-body')) {
        event.preventDefault();
      }
    },
    { passive: false }
  );
}

// Копирование текста по нажатию на иконку справа в Варианте 2
function copyTextToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    return navigator.clipboard.writeText(text).catch(() => fallbackCopyText(text));
  }
  fallbackCopyText(text);
  return Promise.resolve();
}

function fallbackCopyText(text) {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    document.execCommand('copy');
  } catch (err) {
    // Игнорируем, если буфер недоступен
  }
  document.body.removeChild(textarea);
}

const copyToast = document.getElementById('copy-toast');
const COPY_TOAST_DURATION = 2000;
let copyToastTimer = null;

function hideCopyToast() {
  if (!copyToast) return;
  copyToast.classList.remove('is-visible');
  copyToast.setAttribute('aria-hidden', 'true');
}

function showCopyToast() {
  if (!copyToast) return;
  clearTimeout(copyToastTimer);
  copyToast.classList.add('is-visible');
  copyToast.setAttribute('aria-hidden', 'false');
  copyToastTimer = setTimeout(hideCopyToast, COPY_TOAST_DURATION);
}

if (copyToast) {
  copyToast.addEventListener('click', () => {
    clearTimeout(copyToastTimer);
    hideCopyToast();
  });
  copyToast.addEventListener(
    'touchmove',
    (event) => {
      event.preventDefault();
    },
    { passive: false }
  );
}

document.querySelectorAll('.variant2-copy-btn').forEach((button) => {
  button.addEventListener('click', () => {
    const item = button.closest('.variant2-item');
    const valueEl = item ? item.querySelector('.variant2-value') : null;
    const text = valueEl ? valueEl.textContent.trim() : '';
    if (!text) return;
    copyTextToClipboard(text);
    showCopyToast();
  });
});
