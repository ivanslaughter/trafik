import React, { useEffect, useRef, useState } from 'react';
import { Globe } from 'lucide-react';

const SVG_NS = 'http://www.w3.org/2000/svg';
const REGIONAL_SVG_URL = '/assets/aistudio/Paste_December_02__2026_-_4_07AM_8293e2c4';

/** Exact tip coordinates of the 6 secondary emerald pins in #u1d24486fc4-Layer_2 */
const SECONDARY_PIN_TIPS: Array<{ cx: number; cy: number; dur: string; delay: string }> = [
  { cx: 1956.44, cy: 680.77, dur: '4.1s', delay: '0s' },
  { cx: 1965.6, cy: 913.64, dur: '4.4s', delay: '-1.3s' },
  { cx: 2213.14, cy: 742.3, dur: '4.0s', delay: '-2.6s' },
  { cx: 1212.04, cy: 560.34, dur: '4.3s', delay: '-0.75s' },
  { cx: 2044.5, cy: 514.86, dur: '4.2s', delay: '-1.95s' },
  { cx: 2123.4, cy: 333.61, dur: '4.5s', delay: '-3.1s' },
];

const HERO_TARGET_CENTER = { cx: 1522.582, cy: 814.28 };
const HERO_RADAR_CENTER = { cx: 1521.375, cy: 732.49 };

export const RegionalTargetingAnimatedSvg: React.FC = () => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const mountSvg = async () => {
      try {
        const res = await fetch(REGIONAL_SVG_URL);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const rawText = await res.text();
        if (cancelled || !stageRef.current) return;

        const parser = new DOMParser();
        const doc = parser.parseFromString(rawText, 'image/svg+xml');
        const parsedSvg = doc.querySelector('svg');
        if (!parsedSvg) throw new Error('Invalid SVG document');

        // Strip any scripts defensively
        parsedSvg.querySelectorAll('script').forEach((node) => node.remove());

        // Frame artwork to fill full height edge-to-edge like object-cover (cropping left/right)
        parsedSvg.removeAttribute('width');
        parsedSvg.removeAttribute('height');
        parsedSvg.setAttribute('viewBox', '220 0 2160 1560');
        parsedSvg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
        parsedSvg.setAttribute('role', 'img');
        parsedSvg.setAttribute(
          'aria-label',
          'Ilustrasi vektor penargetan geografis laptop dan ponsel ke pin lokasi Nusantara'
        );

        // Hide solid backdrop layer so artwork integrates seamlessly with #0f172a surface
        const bgLayer = parsedSvg.querySelector('#u1d24486fc4-Layer_3');
        if (bgLayer) {
          bgLayer.setAttribute('display', 'none');
        }

        // 1. Hydrate Layer 9: Devices (solid opacity glow), floating widgets, & circuit signal pulses
        const layer9 = parsedSvg.querySelector<SVGGElement>('#u1d24486fc4-Layer_9');
        if (layer9) {
          const directGroups = Array.from(layer9.children).filter(
            (el): el is SVGGElement => el.tagName.toLowerCase() === 'g'
          );

          // Floating UI micro-widgets (children[0])
          if (directGroups[0]) {
            directGroups[0].classList.add('trafik-reg-widgets');
          }

          // Laptop (children[1]) — solid opacity, calm powered glow
          if (directGroups[1]) {
            directGroups[1].classList.add('trafik-reg-device');
            directGroups[1].style.setProperty('--dev-delay', '0s');
          }

          // Circuit routing polylines & endpoint dots (children[2])
          const circuitGroup = directGroups[2];
          if (circuitGroup) {
            const circuitPolylines = Array.from(
              circuitGroup.querySelectorAll<SVGPolylineElement>('polyline')
            );
            const circuitOverlay = doc.createElementNS(SVG_NS, 'g');
            circuitOverlay.setAttribute('data-name', 'Circuit Signal Pulses');

            circuitPolylines.forEach((poly, idx) => {
              const points = poly.getAttribute('points');
              if (!points) return;

              const dur = (3.1 + ((idx * 5) % 7) * 0.28).toFixed(2);
              const delay = (-((idx * 0.72) % 4.2)).toFixed(2);
              // Reverse lines that start at map coords and end near devices so packets flow device -> map
              const isMapToDevice = idx === 0 || idx === 2 || idx >= 7;

              const pulse = doc.createElementNS(SVG_NS, 'polyline');
              pulse.setAttribute('points', points);
              pulse.setAttribute('pathLength', '100');
              pulse.setAttribute(
                'class',
                isMapToDevice
                  ? 'trafik-reg-circuit-pulse trafik-reg-circuit-pulse--reverse'
                  : 'trafik-reg-circuit-pulse'
              );
              pulse.style.setProperty('--c-dur', `${dur}s`);
              pulse.style.setProperty('--c-delay', `${delay}s`);
              circuitOverlay.appendChild(pulse);
            });

            circuitGroup.appendChild(circuitOverlay);

            // Pulse the circuit endpoint circles subtly
            const circuitCircles = Array.from(
              circuitGroup.querySelectorAll<SVGCircleElement>('circle')
            );
            circuitCircles.forEach((circle, idx) => {
              const dotDur = (3.2 + ((idx * 3) % 6) * 0.35).toFixed(2);
              const dotDelay = (-((idx * 0.55) % 3.6)).toFixed(2);
              circle.classList.add('trafik-reg-circuit-dot');
              circle.style.setProperty('--dot-dur', `${dotDur}s`);
              circle.style.setProperty('--dot-delay', `${dotDelay}s`);
            });
          }

          // Smartphone (children[3]) — solid opacity, staggered calm powered glow
          if (directGroups[3]) {
            directGroups[3].classList.add('trafik-reg-device');
            directGroups[3].style.setProperty('--dev-delay', '-2.7s');
          }
        }

        // 2. Hydrate Layer 6: Map Geo-Targeting Network Mesh (routes + 29 geo-nodes)
        const layer6 = parsedSvg.querySelector<SVGGElement>('#u1d24486fc4-Layer_6');
        if (layer6) {
          const geoNodes = Array.from(
            layer6.querySelectorAll<SVGCircleElement>('circle.u1d24486fc4-cls-425')
          );
          geoNodes.forEach((node, idx) => {
            const nDur = (3.8 + ((idx * 7) % 11) * 0.32).toFixed(2);
            const nDelay = (-((idx * 0.43) % 5.6)).toFixed(2);
            node.classList.add('trafik-reg-geo-node');
            node.style.setProperty('--n-dur', `${nDur}s`);
            node.style.setProperty('--n-delay', `${nDelay}s`);
          });

          const meshRoutes = Array.from(
            layer6.querySelectorAll<SVGElement>('polyline.u1d24486fc4-cls-426, line.u1d24486fc4-cls-426')
          );
          const meshOverlay = doc.createElementNS(SVG_NS, 'g');
          meshOverlay.setAttribute('data-name', 'Geo Mesh Signal Pulses');

          meshRoutes.forEach((route, idx) => {
            const tag = route.tagName.toLowerCase();
            const pulse = doc.createElementNS(SVG_NS, tag);

            if (tag === 'polyline') {
              const pts = route.getAttribute('points');
              if (!pts) return;
              pulse.setAttribute('points', pts);
            } else {
              pulse.setAttribute('x1', route.getAttribute('x1') ?? '0');
              pulse.setAttribute('y1', route.getAttribute('y1') ?? '0');
              pulse.setAttribute('x2', route.getAttribute('x2') ?? '0');
              pulse.setAttribute('y2', route.getAttribute('y2') ?? '0');
            }

            const mDur = (3.6 + ((idx * 5) % 8) * 0.35).toFixed(2);
            const mDelay = (-((idx * 0.68) % 4.5)).toFixed(2);
            pulse.setAttribute('pathLength', '100');
            pulse.setAttribute(
              'class',
              idx % 3 === 0
                ? 'trafik-reg-mesh-pulse trafik-reg-mesh-pulse--silver'
                : 'trafik-reg-mesh-pulse'
            );
            pulse.style.setProperty('--m-dur', `${mDur}s`);
            pulse.style.setProperty('--m-delay', `${mDelay}s`);
            meshOverlay.appendChild(pulse);
          });

          layer6.appendChild(meshOverlay);
        }

        // 3. Hydrate Layer 2: Hero Location Pin, Radar Sweep & Concentric Target + 6 Secondary Pins
        const layer2 = parsedSvg.querySelector<SVGGElement>('#u1d24486fc4-Layer_2');
        if (layer2) {
          // Hero target ellipses (3 concentric ellipses at 1522.582, 814.28)
          const targetEllipses = Array.from(
            layer2.querySelectorAll<SVGEllipseElement>(
              'ellipse.u1d24486fc4-cls-472, ellipse.u1d24486fc4-cls-473'
            )
          );
          if (targetEllipses.length > 0) {
            targetEllipses.forEach((el, idx) => {
              el.classList.add('trafik-reg-target-ring');
              el.style.setProperty('--ring-delay', `${(idx * 0.14).toFixed(2)}s`);
            });

            // Insert 2 expanding isometric shockwave rings right behind the concentric target
            const targetParent = targetEllipses[0].parentElement;
            if (targetParent) {
              const waveGroup = doc.createElementNS(SVG_NS, 'g');
              waveGroup.setAttribute('data-name', 'Hero Target Shockwaves');

              [0, 1].forEach((wIdx) => {
                const wave = doc.createElementNS(SVG_NS, 'ellipse');
                wave.setAttribute('cx', String(HERO_TARGET_CENTER.cx));
                wave.setAttribute('cy', String(HERO_TARGET_CENTER.cy));
                wave.setAttribute('rx', '67.827');
                wave.setAttribute('ry', '60.37');
                wave.setAttribute('class', 'trafik-reg-target-wave');
                wave.style.setProperty('--wave-delay', wIdx === 0 ? '0s' : '0.45s');
                waveGroup.appendChild(wave);
              });

              targetParent.insertBefore(waveGroup, targetEllipses[0]);
            }
          }

          // Hero outer circular radar halo
          const radarHalo = layer2.querySelector<SVGEllipseElement>('ellipse.u1d24486fc4-cls-474');
          if (radarHalo) {
            radarHalo.classList.add('trafik-reg-radar-halo');
          }

          // Hero emerald location pin
          const heroPin = layer2.querySelector<SVGPathElement>('path.u1d24486fc4-cls-475');
          if (heroPin) {
            heroPin.classList.add('trafik-reg-hero-pin');
          }

          // Hero radar sweep arc — wrap in exact (cx, cy) pivot group for cross-browser orbital rotation
          const sweepArc = layer2.querySelector<SVGPathElement>('path.u1d24486fc4-cls-476');
          if (sweepArc && sweepArc.parentElement) {
            const parent = sweepArc.parentElement;
            const pivotOuter = doc.createElementNS(SVG_NS, 'g');
            pivotOuter.setAttribute(
              'transform',
              `translate(${HERO_RADAR_CENTER.cx} ${HERO_RADAR_CENTER.cy})`
            );
            pivotOuter.setAttribute('data-name', 'Radar Sweep Pivot');

            const rotatingGroup = doc.createElementNS(SVG_NS, 'g');
            rotatingGroup.setAttribute('class', 'trafik-reg-radar-sweep');

            const unshiftMain = doc.createElementNS(SVG_NS, 'g');
            unshiftMain.setAttribute(
              'transform',
              `translate(${-HERO_RADAR_CENTER.cx} ${-HERO_RADAR_CENTER.cy})`
            );

            // Subtle opposite-side trailing arc for balanced radar sweep
            const trailArc = sweepArc.cloneNode(true) as SVGPathElement;
            trailArc.classList.add('trafik-reg-radar-sweep--trail');
            const trailRotate = doc.createElementNS(SVG_NS, 'g');
            trailRotate.setAttribute('transform', 'rotate(180)');
            const unshiftTrail = doc.createElementNS(SVG_NS, 'g');
            unshiftTrail.setAttribute(
              'transform',
              `translate(${-HERO_RADAR_CENTER.cx} ${-HERO_RADAR_CENTER.cy})`
            );
            unshiftTrail.appendChild(trailArc);
            trailRotate.appendChild(unshiftTrail);

            parent.insertBefore(pivotOuter, sweepArc);
            unshiftMain.appendChild(sweepArc);
            rotatingGroup.appendChild(unshiftMain);
            rotatingGroup.appendChild(trailRotate);
            pivotOuter.appendChild(rotatingGroup);
          }

          // 6 Secondary Emerald Location Pins + tip radar pings
          const secondaryPins = Array.from(
            layer2.querySelectorAll<SVGPathElement>('path.u1d24486fc4-cls-477')
          );

          const pinPingLayer = doc.createElementNS(SVG_NS, 'g');
          pinPingLayer.setAttribute('data-name', 'Secondary Pin Pings');

          secondaryPins.forEach((pin, idx) => {
            const cfg = SECONDARY_PIN_TIPS[idx];
            if (!cfg) return;

            pin.classList.add('trafik-reg-pin');
            pin.style.setProperty('--pin-dur', cfg.dur);
            pin.style.setProperty('--pin-delay', cfg.delay);

            const ping = doc.createElementNS(SVG_NS, 'ellipse');
            ping.setAttribute('cx', String(cfg.cx));
            ping.setAttribute('cy', String(cfg.cy));
            ping.setAttribute('rx', '22');
            ping.setAttribute('ry', '13');
            ping.setAttribute('class', 'trafik-reg-pin-ping');
            ping.style.setProperty('--pin-dur', cfg.dur);
            ping.style.setProperty('--pin-delay', cfg.delay);
            pinPingLayer.appendChild(ping);
          });

          // Insert tip ping rings underneath the first secondary pin so pins float cleanly above them
          if (secondaryPins[0]) {
            let firstPinTopNode: Node | null = secondaryPins[0];
            while (firstPinTopNode && firstPinTopNode.parentNode && firstPinTopNode.parentNode !== layer2) {
              firstPinTopNode = firstPinTopNode.parentNode;
            }
            if (firstPinTopNode && firstPinTopNode.parentNode === layer2) {
              layer2.insertBefore(pinPingLayer, firstPinTopNode);
            } else {
              layer2.appendChild(pinPingLayer);
            }
          }
        }

        const importedSvg = document.importNode(parsedSvg, true);
        const container = stageRef.current;
        container.innerHTML = '';
        container.appendChild(importedSvg);
      } catch {
        if (!cancelled) {
          setHasError(true);
        }
      }
    };

    mountSvg();
    return () => {
      cancelled = true;
    };
  }, []);

  if (hasError) {
    return (
      <div className="w-full h-full flex items-center justify-center p-6">
        <Globe className="w-10 h-10 text-emerald-400" />
      </div>
    );
  }

  return (
    <div
      ref={stageRef}
      className="trafik-regional-svg-stage relative w-full h-full min-h-[240px] overflow-hidden"
    />
  );
};
