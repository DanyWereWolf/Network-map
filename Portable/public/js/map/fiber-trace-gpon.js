/**
 * FiberTraceGpon — веер / каскад сплиттеров: 1 жила → N выходов, у каждой ветки свой КОНЕЦ.
 * Работает для GPON (ONU), МК и обычных листьев. Каскад — колонки уровней.
 * Не смешивается с продольной FiberBase-схемой (один путь).
 */
(function (global) {
    'use strict';

    var TIA = [
        '#0000FF', '#FF8C00', '#00FF00', '#8B4513',
        '#808080', '#FFFFFF', '#FF0000', '#000000',
        '#FFFF00', '#800080', '#FFC0CB', '#00CED1'
    ];

    var MAX_BRANCH_HOPS = 3;
    var MAX_CASCADE_DEPTH = 6;
    var SLOT_H = 90;
    var CARD_W = 140;
    var CARD_H = 72;
    var MID_W = 120;
    var MID_H = 68;
    var HOP_W = 72;
    var HOP_H = 36;
    var HOP_GAP = 14;
    var LEVEL_GAP = 168;
    var SP_IN_OUT = 86;
    /** Зазор OUT → центр карточки КОНЕЦ (без хопов) */
    var LEAF_END_GAP = 188;

    function midTypeBadge(type) {
        if (type === 'optical_cross' || type === 'cross' || type === 'odf' || type === 'optical-cross') {
            return 'Кросс';
        }
        if (type === 'sleeve' || type === 'muff' || type === 'coupling') return 'Муфта';
        if (type === 'splitter') return 'Сплиттер';
        if (type === 'onu') return 'ONU';
        if (type === 'olt') return 'OLT';
        return truncate(getTypeName(type), 10);
    }

    /** Полуширина узла ствола для стыковки жилы */
    function trunkJoinHalf(n, index) {
        if (!n || n.type === 'splitter') return 40;
        if (index === 0) return 66;
        return MID_W / 2;
    }

    function esc(s) {
        if (typeof global.escapeHtml === 'function') return global.escapeHtml(s);
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function svgEsc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function r1(n) { return Math.round(Number(n) * 10) / 10; }

    function getUid(obj) {
        if (typeof global.getObjectUniqueId === 'function') return global.getObjectUniqueId(obj);
        return obj && obj.properties ? obj.properties.get('uniqueId') : null;
    }

    function getTypeName(type) {
        if (typeof global.getObjectTypeName === 'function') return global.getObjectTypeName(type);
        return type || 'Объект';
    }

    function truncate(s, max) {
        s = String(s == null ? '' : s).trim();
        if (s.length <= max) return s;
        return s.slice(0, Math.max(1, max - 1)) + '…';
    }

    function fiberSafe(color) {
        if (!color) return '#3b82f6';
        var c = String(color).trim().toUpperCase();
        if (c === '#FFFFFF' || c === '#FFF' || c === 'WHITE') return '#e2e8f0';
        if (c === '#FFFF00' || c === '#FF0') return '#eab308';
        if (c === '#000000' || c === '#000') return '#1e293b';
        return color;
    }

    function colorForFiber(n) {
        n = Math.max(1, Number(n) || 1);
        return TIA[(n - 1) % 12];
    }

    function isWaypoint(type) {
        return type === 'support' || type === 'attachment' || type === 'manhole';
    }

    function pickBestPath(paths) {
        if (global.FiberTrace && typeof FiberTrace.pickBestPath === 'function') {
            return FiberTrace.pickBestPath(paths) || (paths && paths[0]) || null;
        }
        if (global.FiberTrace && typeof FiberTrace.analyzePathStatus === 'function') {
            var best = null;
            var bestScore = -1;
            (paths || []).forEach(function (p) {
                var st = FiberTrace.analyzePathStatus(p);
                var score = (p && p.length) || 0;
                var hasSplitter = (p || []).some(function (it) {
                    return it && it.type === 'object' && it.objectType === 'splitter';
                });
                if (hasSplitter) score += 2500;
                if (st.status === 'complete') score += 700;
                if (score > bestScore) { bestScore = score; best = p; }
            });
            return best || (paths && paths[0]) || null;
        }
        return (paths && paths[0]) || null;
    }

    function endpointMeta(path) {
        var label = '—';
        if (global.FiberTrace && FiberTrace.getPathEndpointLabel) {
            label = FiberTrace.getPathEndpointLabel(path) || '—';
        }
        for (var i = (path || []).length - 1; i >= 0; i--) {
            var it = path[i];
            if (!it) continue;
            if (it.type === 'object' && it.objectType === 'onu') {
                return { type: 'onu', name: it.objectName || 'ONU', object: it.object };
            }
            if (it.type === 'onuConnection' || it.type === 'splitterOutputToOnu') {
                return {
                    type: 'onu',
                    name: it.onuName || 'ONU',
                    object: it.onu || it.onuObj || null
                };
            }
            if (it.type === 'object' && it.objectType === 'mediaConverter') {
                return { type: 'mediaConverter', name: it.objectName || 'МК', object: it.object };
            }
            if (it.type === 'object' && it.objectType === 'node') {
                return { type: 'node', name: it.objectName || 'Узел', object: it.object };
            }
            if (it.type === 'object' || it.type === 'start') {
                if (it.objectType === 'splitter') continue;
                return {
                    type: it.objectType || 'end',
                    name: it.objectName || getTypeName(it.objectType),
                    object: it.object || null
                };
            }
        }
        return { type: 'end', name: label, object: null };
    }

    function findFirstSplitter(path) {
        for (var i = 0; i < (path || []).length; i++) {
            var it = path[i];
            if (it && it.type === 'object' && it.objectType === 'splitter' && it.object) {
                return { index: i, object: it.object, name: it.objectName || 'Сплиттер' };
            }
        }
        return null;
    }

    function findSplitterAt(path, spId) {
        for (var i = 0; i < (path || []).length; i++) {
            var it = path[i];
            if (it && it.type === 'object' && it.objectType === 'splitter' && it.object &&
                getUid(it.object) === spId) {
                return { index: i, object: it.object, name: it.objectName || 'Сплиттер' };
            }
        }
        return null;
    }

    function nextSplitterAfter(path, fromIdx) {
        for (var i = fromIdx + 1; i < (path || []).length; i++) {
            var it = path[i];
            if (it && it.type === 'object' && it.objectType === 'splitter' && it.object) {
                return { index: i, object: it.object, name: it.objectName || 'Сплиттер' };
            }
        }
        return null;
    }

    function resolveOutIndex(path, hitIdx, splitterObj) {
        for (var j = hitIdx + 1; j < Math.min(path.length, hitIdx + 8); j++) {
            if (path[j] && path[j].outputIndex != null) return Number(path[j].outputIndex);
        }
        var outs = (splitterObj.properties && splitterObj.properties.get('outputConnections')) || [];
        for (var oi = 0; oi < outs.length; oi++) {
            var o = outs[oi];
            if (!o) continue;
            if (path.some(function (s) {
                if (!s) return false;
                if (s.type === 'object' && s.objectType === 'onu' && o.onuId &&
                    getUid(s.object) === o.onuId) return true;
                if ((s.type === 'onuConnection' || s.type === 'splitterOutputToOnu') && o.onuId) {
                    var oid = s.onuId || (s.onu && getUid(s.onu)) || (s.onuObj && getUid(s.onuObj));
                    return oid === o.onuId;
                }
                if (o.cableId && s.type === 'cable' && String(s.cableId) === String(o.cableId)) return true;
                if (o.hostId && s.type === 'object' && getUid(s.object) === o.hostId) return true;
                if (o.nodeId && s.type === 'object' && s.objectType === 'node' &&
                    getUid(s.object) === o.nodeId) return true;
                if (o.splitterId && s.type === 'object' && s.objectType === 'splitter' &&
                    getUid(s.object) === o.splitterId) return true;
                if (o.mediaConverterId && s.type === 'object' && s.objectType === 'mediaConverter' &&
                    getUid(s.object) === o.mediaConverterId) return true;
                return false;
            })) return oi;
        }
        return null;
    }

    function feederFromPath(path) {
        for (var i = 0; i < (path || []).length; i++) {
            if (path[i] && path[i].type === 'cable' && path[i].fiberNumber != null) {
                var n = Number(path[i].fiberNumber);
                var col = colorForFiber(n);
                if (path[i].cable && typeof global.getFiberColors === 'function') {
                    try {
                        var colors = global.getFiberColors(path[i].cable) || [];
                        for (var c = 0; c < colors.length; c++) {
                            if (colors[c] && Number(colors[c].number) === n && colors[c].color) {
                                col = colors[c].color;
                                break;
                            }
                        }
                    } catch (e) {}
                }
                return { fiber: n, color: col };
            }
        }
        return { fiber: 1, color: colorForFiber(1) };
    }

    function trunkLengthM(path) {
        if (global.FiberTrace && typeof FiberTrace.estimatePathDistanceM === 'function') {
            return FiberTrace.estimatePathDistanceM(path);
        }
        return null;
    }

    function extractHops(path, fromIdx, toLeaf) {
        var hops = [];
        var seen = {};
        var endUid = toLeaf && toLeaf.object ? getUid(toLeaf.object) : null;
        for (var i = fromIdx + 1; i < (path || []).length; i++) {
            var it = path[i];
            if (!it || (it.type !== 'object' && it.type !== 'start')) continue;
            if (it.objectType === 'splitter') break;
            if (isWaypoint(it.objectType)) continue;
            if (it.objectType === 'onu' || it.objectType === 'mediaConverter') continue;
            var uid = getUid(it.object);
            if (endUid && uid && uid === endUid) break;
            if (uid && seen[uid]) continue;
            if (uid) seen[uid] = true;
            hops.push({
                type: it.objectType,
                name: it.objectName || getTypeName(it.objectType),
                object: it.object || null,
                port: it.port != null ? it.port : null
            });
        }
        var truncated = false;
        if (hops.length > MAX_BRANCH_HOPS) {
            hops = hops.slice(0, MAX_BRANCH_HOPS);
            truncated = true;
        }
        return { hops: hops, truncated: truncated };
    }

    function splitterRatio(spObj) {
        if (!spObj || !spObj.properties) return 2;
        var ratio = parseInt(spObj.properties.get('splitRatio'), 10) || 0;
        var outs = spObj.properties.get('outputConnections') || [];
        if (!ratio) ratio = Math.max(outs.length, 2);
        return Math.max(ratio, 2);
    }

    function occupiedOutIndices(spObj) {
        var outs = (spObj && spObj.properties && spObj.properties.get('outputConnections')) || [];
        var used = [];
        for (var i = 0; i < outs.length; i++) {
            var o = outs[i];
            if (!o) continue;
            if (o.cableId || o.onuId || o.nodeId || o.mediaConverterId || o.splitterId ||
                o.crossPort != null || o.hostId) {
                used.push(i);
            }
        }
        return used;
    }

    /**
     * Дерево сплиттеров: root + outs → leaf | child splitter | free.
     */
    function buildSplitterTree(spObj, spName, paths, depth) {
        depth = depth || 0;
        var spId = getUid(spObj);
        var ratio = splitterRatio(spObj);
        var outsProp = (spObj.properties && spObj.properties.get('outputConnections')) || [];
        var byOut = {};

        (paths || []).forEach(function (p) {
            var hit = findSplitterAt(p, spId);
            if (!hit) hit = (depth === 0 ? findFirstSplitter(p) : null);
            if (!hit || getUid(hit.object) !== spId) return;
            var oi = resolveOutIndex(p, hit.index, spObj);
            if (oi == null) return;
            var childSp = nextSplitterAfter(p, hit.index);
            var meta = endpointMeta(p);
            var score = (p.length || 0);
            if (meta.type === 'onu') score += 800;
            else if (meta.type === 'mediaConverter') score += 400;
            if (childSp) score += 200;
            if (byOut[oi] && byOut[oi].score >= score) return;

            var branch = {
                outputIndex: oi,
                path: p,
                score: score,
                hitIndex: hit.index
            };
            if (childSp && depth < MAX_CASCADE_DEPTH) {
                branch.kind = 'splitter';
                branch.childObj = childSp.object;
                branch.childName = childSp.name;
            } else {
                branch.kind = 'leaf';
                branch.endpointType = meta.type;
                branch.name = meta.name;
                branch.object = meta.object;
                var hopInfo = extractHops(p, hit.index, meta);
                branch.hops = hopInfo.hops;
                branch.hopsTruncated = hopInfo.truncated;
            }
            byOut[oi] = branch;
        });

        /* Заполнить занятые OUT из свойств, если путь не пришёл */
        occupiedOutIndices(spObj).forEach(function (oi) {
            if (byOut[oi]) return;
            var o = outsProp[oi];
            if (!o) return;
            if (o.splitterId && typeof global.resolveSplitterObject === 'function') {
                var child = global.resolveSplitterObject(o.splitterId);
                if (child && depth < MAX_CASCADE_DEPTH) {
                    byOut[oi] = {
                        outputIndex: oi,
                        kind: 'splitter',
                        childObj: child,
                        childName: (child.properties && child.properties.get('name')) || 'Сплиттер',
                        path: null,
                        score: 50
                    };
                }
            }
        });

        var outs = [];
        for (var oi = 0; oi < ratio; oi++) {
            var br = byOut[oi];
            if (!br) {
                outs.push({ outputIndex: oi, kind: 'free' });
                continue;
            }
            if (br.kind === 'splitter' && br.childObj) {
                var childPaths = (paths || []).filter(function (p) {
                    return !!findSplitterAt(p, getUid(br.childObj));
                });
                if (!childPaths.length && br.path) childPaths = [br.path];
                outs.push({
                    outputIndex: oi,
                    kind: 'splitter',
                    child: buildSplitterTree(br.childObj, br.childName, childPaths, depth + 1)
                });
            } else if (br.kind === 'leaf') {
                outs.push({
                    outputIndex: oi,
                    kind: 'leaf',
                    endpointType: br.endpointType,
                    name: br.name,
                    object: br.object,
                    hops: br.hops || [],
                    hopsTruncated: !!br.hopsTruncated,
                    path: br.path
                });
            } else {
                outs.push({ outputIndex: oi, kind: 'free' });
            }
        }

        return {
            id: spId,
            name: spName || (spObj.properties && spObj.properties.get('name')) || 'Сплиттер',
            object: spObj,
            ratio: ratio,
            level: depth,
            outs: outs
        };
    }

    function countLeaves(node) {
        var n = 0;
        var onu = 0;
        var depth = 0;
        function walk(sp, d) {
            if (!sp) return;
            depth = Math.max(depth, d);
            (sp.outs || []).forEach(function (o) {
                if (o.kind === 'leaf') {
                    n++;
                    if (o.endpointType === 'onu') onu++;
                } else if (o.kind === 'splitter' && o.child) {
                    walk(o.child, d + 1);
                }
            });
        }
        walk(node, 0);
        return { leafCount: n, onuCount: onu, cascadeDepth: depth };
    }

    function countOccupied(node) {
        var n = 0;
        (node.outs || []).forEach(function (o) {
            if (o.kind !== 'free') n++;
        });
        return n;
    }

    function buildTrunkNodes(trunkPath) {
        var trunkNodes = [];
        (trunkPath || []).forEach(function (it) {
            if (!it) return;
            if (it.type === 'start' || it.type === 'object') {
                if (isWaypoint(it.objectType)) return;
                trunkNodes.push({
                    type: it.objectType,
                    name: it.objectName || getTypeName(it.objectType),
                    port: it.port != null ? it.port : null,
                    object: it.object || null,
                    lengthM: it.segmentLengthM != null ? it.segmentLengthM : null
                });
            } else if (it.type === 'oltPortConnection' && it.olt) {
                /* Не дублируем OLT: порт/имя накладываем на уже добавленный узел */
                var last = trunkNodes[trunkNodes.length - 1];
                if (last && last.type === 'olt' && getUid(last.object) &&
                    getUid(last.object) === getUid(it.olt)) {
                    if (it.portNumber != null) last.port = it.portNumber;
                    if (it.oltName) last.name = it.oltName;
                    return;
                }
                trunkNodes.push({
                    type: 'olt',
                    name: it.oltName || 'OLT',
                    port: it.portNumber,
                    object: it.olt
                });
            } else if (it.type === 'cable' && it.segmentLengthM != null) {
                var prevCab = trunkNodes[trunkNodes.length - 1];
                if (prevCab && prevCab.lengthM == null) prevCab.lengthM = it.segmentLengthM;
            }
        });
        var deduped = [];
        trunkNodes.forEach(function (n) {
            var prev = deduped[deduped.length - 1];
            if (prev && getUid(prev.object) && getUid(n.object) &&
                getUid(prev.object) === getUid(n.object)) {
                if (n.port != null && prev.port == null) prev.port = n.port;
                if (n.lengthM != null && prev.lengthM == null) prev.lengthM = n.lengthM;
                if (n.name && (!prev.name || prev.name === getTypeName(prev.type))) prev.name = n.name;
                return;
            }
            deduped.push(n);
        });
        return deduped;
    }

    function buildGponModel(paths) {
        var list = paths || [];
        if (!list.length) return null;
        var trunkSrc = pickBestPath(list);
        var spHit = findFirstSplitter(trunkSrc);
        if (!spHit) return null;

        var root = buildSplitterTree(spHit.object, spHit.name, list, 0);
        var stats = countLeaves(root);
        var occupied = countOccupied(root);

        var feeder = feederFromPath(trunkSrc);
        var trunkPathRaw = trunkSrc.slice(0, spHit.index + 1);
        var enrichedTrunk = trunkPathRaw;
        if (global.FiberTrace && typeof FiberTrace.enrichPathWithLengths === 'function') {
            enrichedTrunk = FiberTrace.enrichPathWithLengths(trunkPathRaw);
        }
        var trunkNodes = buildTrunkNodes(enrichedTrunk);
        var hasOlt = trunkNodes.some(function (n) {
            return n && (n.type === 'olt' || n.type === 'oltGpon');
        });

        /*
         * Веер: ≥2 листа (ONU/МК/хост) ИЛИ OLT+сплиттер с ≥2 занятыми OUT
         * ИЛИ ≥2 пути через корневой сплиттер.
         */
        var pathsThrough = 0;
        var spId = getUid(spHit.object);
        list.forEach(function (p) {
            var hit = findFirstSplitter(p);
            if (hit && getUid(hit.object) === spId) pathsThrough++;
        });

        var useFan = stats.leafCount >= 2 ||
            (hasOlt && occupied >= 2) ||
            (pathsThrough >= 2 && occupied >= 2) ||
            (stats.cascadeDepth >= 1 && occupied >= 1 && stats.leafCount >= 1);

        if (!useFan) return null;
        if (occupied < 1 && stats.leafCount < 1) return null;

        var isGpon = stats.onuCount >= 1 || hasOlt;

        /* Плоский список листьев для совместимости meta */
        var flatBranches = [];
        function collectLeaves(sp, prefixOut) {
            (sp.outs || []).forEach(function (o) {
                if (o.kind === 'leaf') {
                    flatBranches.push({
                        outputIndex: o.outputIndex,
                        endpointType: o.endpointType,
                        name: o.name,
                        object: o.object,
                        hops: o.hops,
                        path: o.path
                    });
                } else if (o.kind === 'splitter' && o.child) {
                    collectLeaves(o.child, (prefixOut || []).concat(o.outputIndex));
                }
            });
        }
        collectLeaves(root, []);

        return {
            feederFiber: feeder.fiber,
            feederColor: feeder.color,
            splitRatio: root.ratio,
            splitterName: root.name,
            splitterObj: root.object,
            trunkNodes: trunkNodes,
            trunkPath: enrichedTrunk,
            trunkLengthM: trunkLengthM(enrichedTrunk),
            root: root,
            branches: flatBranches,
            onuCount: stats.onuCount,
            leafCount: stats.leafCount,
            cascadeDepth: stats.cascadeDepth,
            occupiedOuts: occupied,
            isGpon: isGpon
        };
    }

    function shouldUse(paths) {
        return !!buildGponModel(paths);
    }

    function pushPath(parts, d, stroke, traced) {
        var safe = fiberSafe(stroke);
        if (traced) {
            parts.push('<path d="' + d + '" fill="none" stroke="' + safe +
                '" stroke-width="4.5" stroke-opacity="0.2" stroke-linecap="round" stroke-linejoin="round"/>');
            parts.push('<path d="' + d + '" fill="none" stroke="' + safe +
                '" stroke-width="2.4" stroke-opacity="1" stroke-linecap="round" stroke-linejoin="round"/>');
            parts.push('<path class="trace-sch-signal" d="' + d + '" fill="none" stroke="' + safe +
                '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="0.9"/>');
        } else {
            parts.push('<path d="' + d + '" fill="none" stroke="' + safe +
                '" stroke-width="1.4" stroke-opacity="0.85" stroke-linecap="round" stroke-linejoin="round"/>');
        }
    }

    function bridgeCurve(x0, y0, x1, y1) {
        x0 = r1(x0); y0 = r1(y0); x1 = r1(x1); y1 = r1(y1);
        var mx = r1((x0 + x1) / 2);
        return 'M ' + x0 + ' ' + y0 + ' C ' + mx + ' ' + y0 + ', ' + mx + ' ' + y1 + ', ' + x1 + ' ' + y1;
    }

    function fanCurve(x0, y0, x1, y1) {
        x0 = r1(x0); y0 = r1(y0); x1 = r1(x1); y1 = r1(y1);
        var dx = Math.abs(x1 - x0);
        var dir = x1 >= x0 ? 1 : -1;
        var c0 = Math.max(28, dx * 0.55);
        var c1 = Math.max(18, dx * 0.35);
        return 'M ' + x0 + ' ' + y0 +
            ' C ' + r1(x0 + dir * c0) + ' ' + y0 + ', ' +
            r1(x1 - dir * c1) + ' ' + y1 + ', ' +
            x1 + ' ' + y1;
    }

    function emitEndCard(parts, cx, cy, fiberN, name, typeLabel, extents) {
        var w = CARD_W;
        var h = CARD_H;
        var x0 = r1(cx - w / 2);
        var y0 = r1(cy - h / 2);
        var label = typeLabel || 'ONU';
        var displayName = String(name == null ? '' : name).trim();
        /* «1» / «2» без контекста — показать как ONU 1 */
        if (/^\d+$/.test(displayName) && /onu/i.test(label)) {
            displayName = 'ONU ' + displayName;
        }
        if (!displayName) displayName = label || 'ONU';
        parts.push('<g class="trace-sch-endpoint trace-sch-endpoint--end trace-sch-endpoint--gpon-end">');
        parts.push('<rect class="trace-sch-ep-card" x="' + x0 + '" y="' + y0 +
            '" width="' + w + '" height="' + h + '" rx="10"/>');
        parts.push('<rect class="trace-sch-ep-badge" x="' + r1(x0 + 8) + '" y="' + r1(y0 + 8) +
            '" width="48" height="15" rx="7"/>');
        parts.push('<text class="trace-sch-ep-badge-txt" x="' + r1(x0 + 32) +
            '" y="' + r1(y0 + 19) + '" text-anchor="middle">КОНЕЦ</text>');
        parts.push('<text class="trace-sch-ep-fiber" x="' + r1(x0 + w - 10) + '" y="' +
            r1(y0 + 19) + '" text-anchor="end">ж' + (fiberN != null ? fiberN : '?') + '</text>');
        parts.push('<text class="trace-sch-ep-type" x="' + cx + '" y="' + r1(y0 + 40) +
            '" text-anchor="middle">' + svgEsc(truncate(label, 16)) + '</text>');
        parts.push('<text class="trace-sch-ep-name" x="' + cx + '" y="' + r1(y0 + 56) +
            '" text-anchor="middle"><title>' + svgEsc(displayName) + '</title>' +
            svgEsc(truncate(displayName, 18)) + '</text>');
        parts.push('<circle class="trace-sch-ep-join trace-sch-ep-join--end" cx="' +
            x0 + '" cy="' + cy + '" r="5"/>');
        parts.push('</g>');
        if (extents) extents.maxX = Math.max(extents.maxX || 0, x0 + w);
        return x0;
    }

    function emitHopChip(parts, cx, cy, hop) {
        var x0 = r1(cx - HOP_W / 2);
        var y0 = r1(cy - HOP_H / 2);
        parts.push('<g class="trace-sch-gpon-hop">');
        parts.push('<rect class="trace-sch-col-bg" x="' + x0 + '" y="' + y0 +
            '" width="' + HOP_W + '" height="' + HOP_H + '" rx="7"/>');
        parts.push('<text class="trace-sch-node-port" x="' + cx + '" y="' + r1(cy - 4) +
            '" text-anchor="middle">' + svgEsc(truncate('[' + getTypeName(hop.type) + ']', 12)) + '</text>');
        parts.push('<text class="trace-sch-node-title" x="' + cx + '" y="' + r1(cy + 10) +
            '" text-anchor="middle">' + svgEsc(truncate(hop.name, 10)) + '</text>');
        parts.push('</g>');
    }

    /** Карточка промежуточного узла ствола (кросс и т.п.) — как СТАРТ/КОНЕЦ, без бейджа конца */
    function emitMidNodeCard(parts, cx, cy, node, fiberN) {
        var hasPort = node && node.port != null;
        var w = MID_W;
        var h = hasPort ? MID_H + 12 : MID_H;
        var x0 = r1(cx - w / 2);
        var y0 = r1(cy - h / 2);
        var badge = midTypeBadge(node && node.type);
        var typeL = truncate(getTypeName(node && node.type), 16);
        var nameL = truncate((node && node.name) || typeL, 16);
        parts.push('<g class="trace-sch-endpoint trace-sch-endpoint--gpon-mid">');
        parts.push('<rect class="trace-sch-ep-card" x="' + x0 + '" y="' + y0 +
            '" width="' + w + '" height="' + h + '" rx="10"/>');
        parts.push('<rect class="trace-sch-ep-badge" x="' + r1(x0 + 8) + '" y="' + r1(y0 + 8) +
            '" width="' + Math.min(56, 10 + badge.length * 6.2) + '" height="15" rx="7"/>');
        parts.push('<text class="trace-sch-ep-badge-txt" x="' + r1(x0 + 8 + Math.min(28, 5 + badge.length * 3.1)) +
            '" y="' + r1(y0 + 19) + '" text-anchor="middle">' + svgEsc(badge) + '</text>');
        if (fiberN != null) {
            parts.push('<text class="trace-sch-ep-fiber" x="' + r1(x0 + w - 10) + '" y="' +
                r1(y0 + 19) + '" text-anchor="end">ж' + fiberN + '</text>');
        }
        parts.push('<text class="trace-sch-ep-type" x="' + cx + '" y="' + r1(y0 + 38) +
            '" text-anchor="middle">' + svgEsc(typeL) + '</text>');
        parts.push('<text class="trace-sch-ep-name" x="' + cx + '" y="' + r1(y0 + 54) +
            '" text-anchor="middle"><title>' + svgEsc((node && node.name) || '') + '</title>' +
            svgEsc(nameL) + '</text>');
        if (hasPort) {
            parts.push('<text class="trace-sch-node-port" x="' + cx + '" y="' + r1(y0 + 68) +
                '" text-anchor="middle">порт ' + node.port + '</text>');
        }
        parts.push('<circle class="trace-sch-ep-join" cx="' + x0 + '" cy="' + cy + '" r="5"/>');
        parts.push('<circle class="trace-sch-ep-join" cx="' + r1(x0 + w) + '" cy="' + cy + '" r="5"/>');
        parts.push('</g>');
        return { left: x0, right: r1(x0 + w), half: w / 2 };
    }

    function emitEllipsis(parts, cx, cy) {
        parts.push('<text class="trace-sch-node-port" x="' + cx + '" y="' + r1(cy + 4) +
            '" text-anchor="middle">…</text>');
    }

    function emitSplitterCard(parts, cx, cy, name, ratio) {
        var w = 120;
        var h = 52;
        var x0 = r1(cx - w / 2);
        var y0 = r1(cy - h / 2);
        parts.push('<g class="trace-sch-gpon-splitter">');
        parts.push('<rect class="trace-sch-col-bg" x="' + x0 + '" y="' + y0 +
            '" width="' + w + '" height="' + h + '" rx="8"/>');
        parts.push('<text class="trace-sch-node-title" x="' + cx + '" y="' + r1(cy - 6) +
            '" text-anchor="middle">' + svgEsc(truncate('[Сплиттер] ' + name, 18)) + '</text>');
        parts.push('<text class="trace-sch-node-port" x="' + cx + '" y="' + r1(cy + 12) +
            '" text-anchor="middle">1:' + ratio + '</text>');
        parts.push('</g>');
    }

    /** Высота поддерева в слотах */
    function measureSubtreeSlots(sp) {
        if (!sp || !sp.outs || !sp.outs.length) return 1;
        var sum = 0;
        sp.outs.forEach(function (o) {
            if (o.kind === 'splitter' && o.child) sum += measureSubtreeSlots(o.child);
            else sum += 1;
        });
        return Math.max(sum, sp.ratio || 1);
    }

    function assignOutY(sp, centerY, outYs) {
        var slots = measureSubtreeSlots(sp);
        var totalH = slots * SLOT_H;
        var y0 = centerY - totalH / 2 + SLOT_H / 2;
        var cursor = 0;
        sp.outs.forEach(function (o) {
            if (o.kind === 'splitter' && o.child) {
                var childSlots = measureSubtreeSlots(o.child);
                var childCenter = y0 + (cursor + childSlots / 2 - 0.5) * SLOT_H;
                o._y = childCenter;
                assignOutY(o.child, childCenter, outYs);
                cursor += childSlots;
            } else {
                o._y = y0 + cursor * SLOT_H;
                cursor += 1;
            }
        });
        sp._centerY = centerY;
        sp._topY = y0 - SLOT_H / 2;
        sp._botY = y0 + (slots - 0.5) * SLOT_H + SLOT_H / 2;
    }

    function maxCascadeLevel(sp) {
        var m = sp.level || 0;
        (sp.outs || []).forEach(function (o) {
            if (o.kind === 'splitter' && o.child) {
                m = Math.max(m, maxCascadeLevel(o.child));
            }
        });
        return m;
    }

    function branchChainWidth(out) {
        if (!out || out.kind === 'free') return 0;
        if (out.kind === 'splitter') return 0;
        var hops = out.hops || [];
        var n = hops.length + (out.hopsTruncated ? 1 : 0);
        if (!n) return 0;
        return n * (HOP_W + HOP_GAP) + 8;
    }

    function maxBranchChainWidth(sp) {
        var w = 0;
        (sp.outs || []).forEach(function (o) {
            if (o.kind === 'leaf') w = Math.max(w, branchChainWidth(o));
            if (o.kind === 'splitter' && o.child) w = Math.max(w, maxBranchChainWidth(o.child));
        });
        return w;
    }

    function renderSplitterFan(parts, sp, spInX, stroke, fiberN, levelXs, extents) {
        var spOutX = r1(spInX + SP_IN_OUT);
        var centerY = sp._centerY;
        var ratio = sp.ratio;
        var yRelMin = (sp.outs[0] && sp.outs[0]._y != null) ? (sp.outs[0]._y - centerY) : -SLOT_H;
        var yRelMax = (sp.outs[sp.outs.length - 1] && sp.outs[sp.outs.length - 1]._y != null)
            ? (sp.outs[sp.outs.length - 1]._y - centerY) : SLOT_H;
        if (extents) extents.maxX = Math.max(extents.maxX || 0, spOutX + 96);

        parts.push('<text class="trace-sch-node-title" x="' + r1((spInX + spOutX) / 2) + '" y="' +
            r1(Math.min(centerY + yRelMin, centerY) - CARD_H / 2 - 22) +
            '" text-anchor="middle">' + svgEsc(truncate('[Сплиттер] ' + sp.name, 28)) + '</text>');
        parts.push('<text class="trace-sch-node-port" x="' + r1((spInX + spOutX) / 2) + '" y="' +
            r1(Math.min(centerY + yRelMin, centerY) - CARD_H / 2 - 8) +
            '" text-anchor="middle">1:' + ratio + (sp.level ? (' · L' + (sp.level + 1)) : '') + '</text>');

        parts.push('<rect class="trace-sch-col-bg" x="' + r1(spInX - 12) + '" y="' + r1(centerY - 14) +
            '" width="24" height="28" rx="5"/>');
        parts.push('<text class="trace-sch-col-cap" x="' + spInX + '" y="' + r1(centerY - 20) +
            '" text-anchor="middle">IN</text>');
        parts.push('<circle cx="' + spInX + '" cy="' + centerY + '" r="5" fill="' + stroke +
            '" stroke="#0f172a" stroke-width="1"/>');

        var outBgTop = r1(centerY + yRelMin - 14);
        var outBgH = r1((yRelMax - yRelMin) + 28);
        parts.push('<rect class="trace-sch-col-bg" x="' + r1(spOutX - 12) + '" y="' + outBgTop +
            '" width="24" height="' + Math.max(28, outBgH) + '" rx="8"/>');
        parts.push('<text class="trace-sch-col-cap" x="' + spOutX + '" y="' + r1(outBgTop - 6) +
            '" text-anchor="middle">OUT</text>');

        var nextLevelX = levelXs[(sp.level || 0) + 1];
        var endBaseX = nextLevelX != null ? nextLevelX : r1(spOutX + LEAF_END_GAP);

        sp.outs.forEach(function (o) {
            var oy = o._y;
            var oi = o.outputIndex;
            if (o.kind === 'free') {
                parts.push('<circle cx="' + spOutX + '" cy="' + oy + '" r="3.5" fill="#fff" stroke="#94a3b8" stroke-width="1"/>');
                parts.push('<text class="trace-sch-fiber-num" x="' + r1(spOutX - 10) + '" y="' + r1(oy + 3) +
                    '" text-anchor="end">' + (oi + 1) + '</text>');
                parts.push('<text class="trace-sch-node-port" x="' + r1(spOutX + 28) + '" y="' + r1(oy + 3) +
                    '" text-anchor="start">свободен</text>');
                if (extents) extents.maxX = Math.max(extents.maxX || 0, spOutX + 96);
                return;
            }

            pushPath(parts, bridgeCurve(spInX, centerY, spOutX, oy), stroke, true);
            parts.push('<circle cx="' + spOutX + '" cy="' + oy + '" r="4.5" fill="' + stroke +
                '" stroke="#0f172a" stroke-width="1"/>');
            parts.push('<text class="trace-sch-fiber-num trace-sch-fiber-num--traced" x="' +
                r1(spOutX - 10) + '" y="' + r1(oy + 3) + '" text-anchor="end">' +
                (oi + 1) + '</text>');

            if (o.kind === 'splitter' && o.child) {
                var childInX = levelXs[o.child.level];
                if (childInX == null) childInX = r1(spOutX + LEVEL_GAP);
                emitSplitterCard(parts, r1((spOutX + childInX) / 2), oy, o.child.name, o.child.ratio);
                pushPath(parts, fanCurve(spOutX, oy, childInX, o.child._centerY), stroke, true);
                renderSplitterFan(parts, o.child, childInX, stroke, fiberN, levelXs, extents);
                return;
            }

            /* leaf + hops: OUT → hop… → КОНЕЦ */
            var prevX = spOutX;
            var hops = o.hops || [];
            hops.forEach(function (hop) {
                var hx = r1(prevX + HOP_GAP + HOP_W / 2);
                pushPath(parts, 'M ' + prevX + ' ' + oy + ' L ' + r1(hx - HOP_W / 2) + ' ' + oy, stroke, true);
                emitHopChip(parts, hx, oy, hop);
                prevX = r1(hx + HOP_W / 2);
            });
            if (o.hopsTruncated) {
                var ex = r1(prevX + 16);
                pushPath(parts, 'M ' + prevX + ' ' + oy + ' L ' + ex + ' ' + oy, stroke, true);
                emitEllipsis(parts, ex, oy);
                prevX = r1(ex + 12);
            }
            var endX = r1(Math.max(endBaseX, prevX + HOP_GAP + CARD_W / 2));
            var joinX = emitEndCard(
                parts, endX, oy, fiberN, o.name,
                o.endpointType === 'onu' ? 'ONU' : getTypeName(o.endpointType),
                extents
            );
            pushPath(parts, fanCurve(prevX, oy, joinX, oy), stroke, true);
        });
    }

    function renderGponSvg(model) {
        if (!model || !model.root) return '';
        var stroke = fiberSafe(model.feederColor);
        var fiberN = model.feederFiber;
        var trunkNodes = (model.trunkNodes || []).slice();
        var root = model.root;
        var parts = [];

        var padX = 40;
        var nodeGap = 168;
        var nodeXs = [];
        var x = padX + 70;
        var fanX = 0;
        trunkNodes.forEach(function (n, i) {
            if (i === 0) {
                nodeXs.push(x);
                x += 66 + 36 + MID_W / 2; /* СТАРТ → центр первого кросса */
            } else if (n.type === 'splitter') {
                fanX = x + 28;
                nodeXs.push(fanX);
            } else {
                nodeXs.push(x);
                x += nodeGap;
            }
        });
        if (!fanX) {
            fanX = x + 28;
            if (!trunkNodes.length || trunkNodes[trunkNodes.length - 1].type !== 'splitter') {
                trunkNodes = trunkNodes.concat([{
                    type: 'splitter',
                    name: model.splitterName || 'Сплиттер',
                    object: model.splitterObj
                }]);
                nodeXs.push(fanX);
            }
        }

        var rootSlots = measureSubtreeSlots(root);
        var topLabelH = 56;
        var trunkY = r1(topLabelH + (rootSlots * SLOT_H) / 2);
        assignOutY(root, trunkY);

        var cascadeLevels = maxCascadeLevel(root);
        var hopPad = maxBranchChainWidth(root);
        var levelXs = [];
        levelXs[0] = r1(fanX - 28);
        for (var lv = 1; lv <= cascadeLevels; lv++) {
            levelXs[lv] = r1(levelXs[lv - 1] + SP_IN_OUT + LEVEL_GAP + (lv === 1 ? hopPad * 0.15 : 0));
        }
        /* Ширина: правый край карточки КОНЕЦ + pad (раньше endColPad был короче LEAF_END_GAP) */
        var maxEndRight = 0;
        for (var elv = 0; elv <= cascadeLevels; elv++) {
            var spOutEst = (levelXs[elv] || 0) + SP_IN_OUT;
            var leafCx = levelXs[elv + 1] != null ? levelXs[elv + 1] : (spOutEst + LEAF_END_GAP);
            leafCx = Math.max(leafCx, spOutEst + hopPad + HOP_GAP + CARD_W / 2);
            maxEndRight = Math.max(maxEndRight, leafCx + CARD_W / 2);
        }
        var width = r1(Math.max(maxEndRight, (levelXs[0] || 0) + SP_IN_OUT + 100) + padX);
        var height = r1(Math.max(
            trunkY + (rootSlots * SLOT_H) / 2 + CARD_H / 2 + 48,
            (root._botY || trunkY) + CARD_H / 2 + 40
        ));

        var body = [];
        var extents = { maxX: padX + 70 + 66 };

        /* СТАРТ */
        if (trunkNodes[0]) {
            var sx = nodeXs[0];
            var startH = trunkNodes[0].port != null ? 84 : 72;
            var startTop = trunkY - (startH / 2);
            body.push('<g class="trace-sch-endpoint trace-sch-endpoint--start">');
            body.push('<rect class="trace-sch-ep-card" x="' + r1(sx - 66) + '" y="' + r1(startTop) +
                '" width="132" height="' + startH + '" rx="10"/>');
            body.push('<rect class="trace-sch-ep-badge" x="' + r1(sx - 58) + '" y="' + r1(startTop + 8) +
                '" width="48" height="15" rx="7"/>');
            body.push('<text class="trace-sch-ep-badge-txt" x="' + r1(sx - 34) + '" y="' + r1(startTop + 19) +
                '" text-anchor="middle">СТАРТ</text>');
            body.push('<text class="trace-sch-ep-fiber" x="' + r1(sx + 56) + '" y="' + r1(startTop + 19) +
                '" text-anchor="end">ж' + fiberN + '</text>');
            body.push('<text class="trace-sch-ep-type" x="' + sx + '" y="' + r1(trunkY + 2) +
                '" text-anchor="middle">' + svgEsc(truncate(getTypeName(trunkNodes[0].type), 16)) + '</text>');
            body.push('<text class="trace-sch-ep-name" x="' + sx + '" y="' + r1(trunkY + 18) +
                '" text-anchor="middle">' + svgEsc(truncate(trunkNodes[0].name, 18)) + '</text>');
            if (trunkNodes[0].port != null) {
                body.push('<text class="trace-sch-node-port" x="' + sx + '" y="' + r1(trunkY + 34) +
                    '" text-anchor="middle">порт ' + trunkNodes[0].port + '</text>');
            }
            body.push('</g>');
        }

        for (var i = 0; i < trunkNodes.length; i++) {
            var n = trunkNodes[i];
            var nx = nodeXs[i];
            /* Ребро к сплиттеру рисуем отдельно — на его IN (spInX), не на центр колонки */
            if (i > 0 && n.type !== 'splitter') {
                var prevN = trunkNodes[i - 1];
                var fromX = r1(nodeXs[i - 1] + trunkJoinHalf(prevN, i - 1));
                var toX = r1(nx - trunkJoinHalf(n, i));
                pushPath(body, 'M ' + fromX + ' ' + trunkY + ' L ' + toX + ' ' + trunkY, stroke, true);
                /* lengthM на узле = длина кабеля ПОСЛЕ него → на ребре i-1→i берём у предыдущего */
                var edgeLen = prevN ? prevN.lengthM : null;
                if (edgeLen != null) {
                    body.push('<text class="trace-sch-len" x="' + r1((fromX + toX) / 2) +
                        '" y="' + r1(trunkY - 12) + '" text-anchor="middle">' +
                        svgEsc('~' + edgeLen + ' м') + '</text>');
                }
            }
            if (n.type === 'splitter') continue;
            if (i === 0) continue;
            emitMidNodeCard(body, nx, trunkY, n, fiberN);
        }

        var spInX = levelXs[0];
        var lastNonSp = null;
        for (var li = trunkNodes.length - 1; li >= 0; li--) {
            if (trunkNodes[li].type !== 'splitter') { lastNonSp = li; break; }
        }
        if (lastNonSp != null) {
            var toSpFrom = r1(nodeXs[lastNonSp] + trunkJoinHalf(trunkNodes[lastNonSp], lastNonSp));
            pushPath(body, 'M ' + toSpFrom + ' ' + trunkY + ' L ' + spInX + ' ' + trunkY, stroke, true);
            var toSpLen = trunkNodes[lastNonSp].lengthM;
            if (toSpLen != null) {
                body.push('<text class="trace-sch-len" x="' + r1((toSpFrom + spInX) / 2) +
                    '" y="' + r1(trunkY - 12) + '" text-anchor="middle">' +
                    svgEsc('~' + toSpLen + ' м') + '</text>');
            }
        }

        renderSplitterFan(body, root, spInX, stroke, fiberN, levelXs, extents);

        width = r1(Math.max(width, (extents.maxX || 0) + padX));
        parts.push('<svg class="trace-schematic-svg trace-schematic-svg--fiberbase trace-schematic-svg--gpon" viewBox="0 0 ' +
            width + ' ' + height + '" width="' + width + '" height="' + height +
            '" data-base-w="' + width + '" data-base-h="' + height +
            '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Схема GPON">');
        parts.push(body.join(''));
        parts.push('</svg>');
        return parts.join('');
    }

    function buildSchematicHtml(paths) {
        var model = buildGponModel(paths);
        if (!model) return '';

        var isGpon = !!model.isGpon;
        var mode = isGpon ? 'gpon' : 'splitter-fan';
        var title = isGpon ? 'Трассировка GPON' : 'Разветвление сплиттера';
        var endBadge = isGpon ? 'GPON' : 'Сплиттер';
        var ratioParts = [];
        function collectRatios(sp) {
            if (!sp) return;
            ratioParts.push('1:' + sp.ratio);
            (sp.outs || []).forEach(function (o) {
                if (o.kind === 'splitter' && o.child) collectRatios(o.child);
            });
        }
        collectRatios(model.root);
        var ratioLabel = ratioParts.filter(function (v, i, a) { return a.indexOf(v) === i; }).join(' → ');
        var endStrong = isGpon
            ? (model.onuCount + ' ONU · ' + ratioLabel)
            : (model.leafCount + ' конца · ' + ratioLabel);
        if (model.cascadeDepth > 0) {
            endStrong += ' · каскад L' + (model.cascadeDepth + 1);
        }
        var hint = isGpon
            ? ('GPON: у каждого выхода свой КОНЕЦ' +
                (model.cascadeDepth > 0 ? ', каскад сплиттеров колонками' : '') +
                '. Все ветки — жила ж' + String(model.feederFiber) +
                (model.trunkLengthM != null ? (', ствол ~' + model.trunkLengthM + ' м') : '') +
                '. Ctrl+колёсико — масштаб.')
            : ('Сплиттер делит одну жилу на несколько: у каждой ветки свой КОНЕЦ. Жила ж' +
                String(model.feederFiber) + '. Ctrl+колёсико — масштаб.');

        var html = '<div class="trace-schematic trace-schematic--studio trace-schematic--fiberbase trace-schematic--gpon" data-trace-mode="' + mode + '">';
        html += '<div class="trace-schematic-head"><div class="trace-schematic-title-row">';
        html += '<div class="trace-schematic-title">' + esc(title) + '</div></div>';
        html += '<div class="trace-schematic-tools"><div class="trace-sch-zoom-controls">';
        html += '<button type="button" class="trace-sch-zoom-btn" data-trace-sch-zoom="out" title="Уменьшить">−</button>';
        html += '<input type="range" class="trace-sch-zoom-slider" min="25" max="250" value="100" step="5" aria-label="Масштаб">';
        html += '<span class="trace-sch-zoom-label">100%</span>';
        html += '<button type="button" class="trace-sch-zoom-btn" data-trace-sch-zoom="in" title="Увеличить">+</button>';
        html += '<button type="button" class="trace-sch-zoom-btn" data-trace-sch-zoom="fit" title="Вписать">⊡</button>';
        html += '</div>';
        html += '<button type="button" class="trace-sch-zoom-btn trace-sch-pdf-btn" data-trace-sch-pdf="1" title="Экспорт PDF">⎙</button>';
        html += '</div></div>';

        html += '<div class="trace-sch-export-root"><div class="trace-sch-meta-row">';
        html += '<div class="trace-sch-meta-main"><div class="trace-endpoint-summary">';
        html += '<div class="trace-endpoint-summary__side trace-endpoint-summary__side--start">';
        html += '<span class="trace-endpoint-summary__badge">Старт</span>';
        var startN = model.trunkNodes[0];
        html += '<strong>' + esc(startN ? startN.name : 'Старт') + '</strong>';
        html += '<span class="trace-endpoint-summary__muted">' +
            esc(startN ? getTypeName(startN.type) : '') +
            (model.feederFiber != null ? ' · ж' + model.feederFiber : '') +
            (model.trunkLengthM != null ? ' · ~' + model.trunkLengthM + ' м' : '') +
            '</span></div>';
        html += '<span class="trace-endpoint-summary__arrow" aria-hidden="true">→</span>';
        html += '<div class="trace-endpoint-summary__side trace-endpoint-summary__side--end">';
        html += '<span class="trace-endpoint-summary__badge">' + esc(endBadge) + '</span>';
        html += '<strong>' + esc(endStrong) + '</strong>';
        html += '<span class="trace-endpoint-summary__muted">одна жила → все выходы</span></div>';
        html += '</div></div>';
        if (model.trunkLengthM != null) {
            html += '<div class="trace-sch-meta-side"><div class="trace-sch-length-card">';
            html += '<div class="trace-sch-length-label">Ствол</div>';
            html += '<div class="trace-sch-length-value">~' + esc(String(model.trunkLengthM)) + ' м</div>';
            html += '</div></div>';
        }
        html += '</div>';

        html += '<div class="trace-schematic-scroll"><div class="trace-sch-zoom-inner">';
        html += renderGponSvg(model);
        html += '</div></div></div>';
        html += '<p class="trace-schematic-hint">' + esc(hint) + '</p>';
        html += '</div>';
        return html;
    }

    global.FiberTraceGpon = {
        shouldUse: shouldUse,
        buildGponModel: buildGponModel,
        buildSchematicHtml: buildSchematicHtml,
        renderGponSvg: renderGponSvg
    };
})(typeof window !== 'undefined' ? window : this);
