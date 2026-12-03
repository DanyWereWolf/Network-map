function traceUidEq(a, b) {
    if (a == null || b == null) return false;
    return String(a) === String(b);
}
function collectNodeSplitterFiberConnections(nodeUniqueId, seen) {
    var list = [];
    if (!nodeUniqueId) return list;
    seen = seen || new Set();

    function scanSplitter(sp, hostObj) {
        if (!sp || !sp.properties) return;
        var spId = getObjectUniqueId(sp);
        if (!spId) return;
        var outputs = sp.properties.get('outputConnections') || [];
        var spName = sp.properties.get('name') || 'Сплиттер';
        var host = hostObj || sp._host || null;
        var hostName = host && host.properties ? (host.properties.get('name') || 'Кросс') : 'Кросс';
        var hostUid = host ? getObjectUniqueId(host) : null;
        var hostIn = getSplitterHostInputFiber(sp);

        for (var oi = 0; oi < outputs.length; oi++) {
            var outConn = outputs[oi];
            if (!outConn || outConn.nodeId !== nodeUniqueId) continue;
            var dedupeKey = 'sp:' + spId + ':' + oi;
            if (seen.has(dedupeKey)) continue;
            seen.add(dedupeKey);
            list.push({
                source: 'splitter',
                crossObj: host,
                crossName: hostName,
                crossUniqueId: hostUid,
                cableId: hostIn ? hostIn.cableId : null,
                fiberNumber: hostIn ? hostIn.fiberNumber : null,
                fiberLabel: '',
                splitterId: spId,
                splitterName: spName,
                outputIndex: oi,
                outputNumber: oi + 1,
                switchPort: outConn.switchPort != null ? outConn.switchPort : null
            });
        }
    }

    if (window.EmbeddedSplitters) {
        EmbeddedSplitters.forEach(function(sp) {
            scanSplitter(sp, sp._host);
        });
    }
    objects.forEach(function(o) {
        if (!o.properties || o.properties.get('type') !== 'splitter') return;
        scanSplitter(o, null);
    });
    return list;
}

function nodePanelFiberStillExists(cableId, fiberNumber) {
    if (!cableId || fiberNumber == null || isNaN(fiberNumber)) return false;
    var cable = typeof findCableByUniqueId === 'function'
        ? findCableByUniqueId(cableId)
        : (typeof MapPerf !== 'undefined' && MapPerf.getByUid ? MapPerf.getByUid(cableId, 'cable') : null);
    if (!cable || !cable.properties) return false;
    var n = typeof getFiberCount === 'function' ? getFiberCount(cable) : 0;
    return fiberNumber >= 1 && fiberNumber <= n;
}

var _nodeFibersIndex = null;
var _nodeFibersIndexEpoch = -1;

function invalidateNodeConnectedFibersIndex() {
    _nodeFibersIndex = null;
    _nodeFibersIndexEpoch = -1;
}
window.invalidateNodeConnectedFibersIndex = invalidateNodeConnectedFibersIndex;

function ensureNodeConnectedFibersIndex() {
    var epoch = window._mapDataEpoch || 0;
    if (_nodeFibersIndex && _nodeFibersIndexEpoch === epoch) return _nodeFibersIndex;

    var idx = new Map();
    function pushConn(nodeId, conn) {
        if (!nodeId || !conn) return;
        var key = String(nodeId);
        var arr = idx.get(key);
        if (!arr) {
            arr = [];
            idx.set(key, arr);
        }
        arr.push(conn);
    }

    if (typeof objects !== 'undefined' && Array.isArray(objects)) {
        for (var oi = 0; oi < objects.length; oi++) {
            var obj = objects[oi];
            if (!obj || !obj.properties) continue;
            var ht = obj.properties.get('type');
            if (!isFiberHostType(ht)) continue;
            var nodeConnections = obj.properties.get('nodeConnections');
            if (!nodeConnections) continue;
            var fiberLabels = obj.properties.get('fiberLabels') || {};
            var hostName = obj.properties.get('name') || (ht === 'cross' ? 'Кросс без имени' : 'Муфта без имени');
            var hostUniqueId = obj.properties.get('uniqueId');
            var keys = Object.keys(nodeConnections);
            for (var ki = 0; ki < keys.length; ki++) {
                var key = keys[ki];
                var conn = nodeConnections[key];
                if (!conn || !conn.nodeId) continue;
                var parts = key.split('-');
                var fiberNumber = parseInt(parts.pop(), 10);
                var cableId = parts.join('-');
                pushConn(conn.nodeId, {
                    source: ht,
                    crossObj: obj,
                    crossName: hostName,
                    crossUniqueId: hostUniqueId,
                    cableId: cableId,
                    fiberNumber: fiberNumber,
                    fiberLabel: fiberLabels[key] || '',
                    switchPort: conn.switchPort != null ? conn.switchPort : null,
                    _connKey: ht + ':' + cableId + '-' + fiberNumber
                });
            }
        }
    }

    var splitterSeen = new Set();
    function indexSplitter(sp, hostObj) {
        if (!sp || !sp.properties) return;
        var spId = getObjectUniqueId(sp);
        if (!spId) return;
        var outputs = sp.properties.get('outputConnections') || [];
        var spName = sp.properties.get('name') || 'Сплиттер';
        var host = hostObj || sp._host || null;
        var hostName = host && host.properties ? (host.properties.get('name') || 'Кросс') : 'Кросс';
        var hostUid = host ? getObjectUniqueId(host) : null;
        var hostIn = typeof getSplitterHostInputFiber === 'function' ? getSplitterHostInputFiber(sp) : null;
        for (var oi = 0; oi < outputs.length; oi++) {
            var outConn = outputs[oi];
            if (!outConn || !outConn.nodeId) continue;
            var dedupeKey = 'sp:' + spId + ':' + oi;
            if (splitterSeen.has(dedupeKey)) continue;
            splitterSeen.add(dedupeKey);
            pushConn(outConn.nodeId, {
                source: 'splitter',
                crossObj: host,
                crossName: hostName,
                crossUniqueId: hostUid,
                cableId: hostIn ? hostIn.cableId : null,
                fiberNumber: hostIn ? hostIn.fiberNumber : null,
                fiberLabel: '',
                splitterId: spId,
                splitterName: spName,
                outputIndex: oi,
                outputNumber: oi + 1,
                switchPort: outConn.switchPort != null ? outConn.switchPort : null,
                _connKey: dedupeKey
            });
        }
    }
    if (window.EmbeddedSplitters && typeof EmbeddedSplitters.forEach === 'function') {
        EmbeddedSplitters.forEach(function(sp) { indexSplitter(sp, sp._host); });
    }
    if (typeof objects !== 'undefined' && Array.isArray(objects)) {
        for (var si = 0; si < objects.length; si++) {
            var so = objects[si];
            if (so && so.properties && so.properties.get('type') === 'splitter') indexSplitter(so, null);
        }
    }

    _nodeFibersIndex = idx;
    _nodeFibersIndexEpoch = epoch;
    return idx;
}

function getNodeConnectedFibers(nodeUniqueId) {
    const connectedFibers = [];
    if (!nodeUniqueId) return connectedFibers;

    var idx = ensureNodeConnectedFibersIndex();
    var raw = idx.get(String(nodeUniqueId)) || [];
    var seen = new Set();

    for (var i = 0; i < raw.length; i++) {
        var conn = raw[i];
        if (!conn) continue;
        var dedupeKey = conn._connKey || (conn.source + ':' + conn.cableId + '-' + conn.fiberNumber);
        if (seen.has(dedupeKey)) continue;
        if (conn.source !== 'splitter') {
            if (!nodePanelFiberStillExists(conn.cableId, conn.fiberNumber)) continue;
        }
        seen.add(dedupeKey);
        connectedFibers.push(conn);
    }

    return connectedFibers;
}

function pathReachesNodeViaSplitter(path, nodeUid, splitterId) {
    if (!path || !nodeUid) return false;
    for (var i = 0; i < path.length; i++) {
        var item = path[i];
        if (item.type === 'splitterOutputToNode' && item.nodeObj) {
            if (getObjectUniqueId(item.nodeObj) !== nodeUid) continue;
            if (splitterId && item.splitter && getObjectUniqueId(item.splitter) !== splitterId) continue;
            return true;
        }
    }
    return false;
}

function traceFromNodeSplitter(nodeObj, splitterId, outputIndex) {
    if (!nodeObj || !splitterId) return;
    var sp = resolveSplitterObject(splitterId);
    if (!sp) {
        showError('Сплиттер не найден. Информация обновлена.', 'Данные устарели');
        showObjectInfo(nodeObj);
        return;
    }
    syncSplitterInputFromHost(sp);
    var hostIn = getSplitterHostInputFiber(sp);
    if (!hostIn || !hostIn.hostObj || !hostIn.cableId || hostIn.fiberNumber == null) {
        showError('Не найден вход сплиттера на кроссе.', 'Трассировка');
        return;
    }
    var outs = sp.properties.get('outputConnections') || [];
    var outConn = outs[outputIndex];
    if (!outConn || outConn.nodeId !== getObjectUniqueId(nodeObj)) {
        showError('Выход сплиттера был отключён. Информация обновлена.', 'Данные устарели');
        showObjectInfo(nodeObj);
        return;
    }
    var nodeUid = getObjectUniqueId(nodeObj);
    var nodeName = nodeObj.properties.get('name') || 'Узел';
    var spName = sp.properties.get('name') || 'Сплиттер';
    runFiberTraceWithLoading({
        title: 'Трассировка к узлу',
        subtitle: nodeName + ' · выход сплиттера ' + (outputIndex + 1)
    }, function(ctl) {
        return (async function() {
            if (ctl && ctl.setProgress) ctl.setProgress('Строим маршрут…', 'Обходим кабели и сварки', 20);
            if (ctl && ctl.yield) await ctl.yield(16);
            if (ctl && ctl.isCancelled && ctl.isCancelled()) return;
            var res = traceAllFiberPathsFromObject(hostIn.hostObj, hostIn.cableId, hostIn.fiberNumber);
            if (res.error) {
                failFiberTraceLoading('Ошибка трассировки: ' + res.error, false);
                return;
            }
            if (!res.paths.length) {
                failFiberTraceLoading('Путь не найден', true);
                return;
            }
            if (ctl && ctl.setProgress) ctl.setProgress('Собираем ветки…', 'Готовим шаги маршрута', 50);
            if (ctl && ctl.yield) await ctl.yield(16);
            if (ctl && ctl.isCancelled && ctl.isCancelled()) return;
            var paths = res.paths.filter(function(p) { return pathReachesNodeViaSplitter(p, nodeUid, splitterId); });
            if (!paths.length) paths = res.paths;
            var bodyHtml = '<p class="trace-intro">Узел «' + escapeHtml(nodeName) + '» · сплиттер «' + escapeHtml(spName) + '», выход ' + (outputIndex + 1) + '</p>';
            if (paths.length > 1 && window.FiberTrace && FiberTrace.renderPathsOverviewHtml) {
                bodyHtml += FiberTrace.renderPathsOverviewHtml(paths);
            }
            var stepNum = 1;
            for (var pi = 0; pi < paths.length; pi++) {
                if (ctl && ctl.isCancelled && ctl.isCancelled()) return;
                if (paths.length > 1 && pi > 0) {
                    bodyHtml += '<div class="trace-branch-separator" data-branch-index="' + pi + '">' + escapeHtml(FiberTrace.getPathEndpointLabel(paths[pi])) + '</div>';
                }
                var pathHtml = renderOnePathToTraceHtml(paths[pi], stepNum);
                bodyHtml += '<div class="trace-branch-block" data-branch-index="' + pi + '">' + pathHtml.html + '</div>';
                stepNum = pathHtml.nextStepNumber;
                if (ctl && ctl.setProgress && (pi % 2 === 0 || pi === paths.length - 1)) {
                    var pctHtml = 50 + Math.round(((pi + 1) / Math.max(1, paths.length)) * 18);
                    ctl.setProgress('Собираем ветки…', 'Ветка ' + (pi + 1) + ' из ' + paths.length, pctHtml);
                }
                if (ctl && ctl.yield && (pi % 2 === 1 || paths.length > 6)) await ctl.yield(0);
            }
            if (ctl && ctl.setProgress) ctl.setProgress('Строим схему волокон…', 'Кассеты, сварки и ветки', 70);
            if (ctl && ctl.yield) await ctl.yield(24);
            if (ctl && ctl.isCancelled && ctl.isCancelled()) return;
            bodyHtml = (typeof appendFiberTraceExtrasHtmlAsync === 'function')
                ? await appendFiberTraceExtrasHtmlAsync(bodyHtml, paths, ctl)
                : ((typeof appendFiberTraceExtrasHtml === 'function')
                    ? appendFiberTraceExtrasHtml(bodyHtml, paths)
                    : bodyHtml + ((window.FiberTrace && FiberTrace.buildTraceActionsHtml) ? FiberTrace.buildTraceActionsHtml() : ''));
            if (ctl && ctl.setProgress) ctl.setProgress('Готово', 'Открываем трассировку', 100);
            if (ctl && ctl.yield) await ctl.yield(20);
            if (ctl && ctl.isCancelled && ctl.isCancelled()) return;
            openFiberTraceModal({
                title: 'Трассировка к узлу',
                subtitle: nodeName + ' · выход сплиттера ' + (outputIndex + 1),
                bodyHtml: bodyHtml,
                paths: paths
            });
        })();
    });
}

function traceFromNode(hostUniqueId, cableId, fiberNumber) {

        const hostObj = objects.find(obj =>
        obj.properties &&
        isFiberHostType(obj.properties.get('type')) &&
        obj.properties.get('uniqueId') === hostUniqueId
    );

        if (!hostObj) {
        showError('Кросс или муфта были удалены. Информация обновлена.', 'Данные устарели');
        if (currentModalObject && currentModalObject.properties) {
            var currentType = currentModalObject.properties.get('type');
            if (currentType === 'node' || currentType === 'camera') {
                showObjectInfo(currentModalObject);
            }
        }
        return;
    }

    const cable = objects.find(c => c.properties && c.properties.get('type') === 'cable' && c.properties.get('uniqueId') === cableId);
    if (!cable) {
        showError('Кабель был удалён. Информация обновлена.', 'Данные устарели');
        if (currentModalObject && currentModalObject.properties) {
            var currentType = currentModalObject.properties.get('type');
            if (currentType === 'node' || currentType === 'camera') {
                showObjectInfo(currentModalObject);
            }
        }
        return;
    }

    const nodeConn = resolveHostNodeConnectionAtFiber(hostObj, cableId, fiberNumber);

        if (!nodeConn) {
        showError('Соединение было удалено. Информация обновлена.', 'Данные устарели');
        if (currentModalObject && currentModalObject.properties) {
            var currentType = currentModalObject.properties.get('type');
            if (currentType === 'node' || currentType === 'camera') {
                showObjectInfo(currentModalObject);
            }
        }
        return;
    }

    let nodeObj = objects.find(obj =>
        obj.properties &&
        obj.properties.get('type') === 'node' &&
        obj.properties.get('uniqueId') === nodeConn.nodeConn.nodeId
    );

    var traceOptions = null;
    if (nodeObj) {
        var hostUid = getObjectUniqueId(hostObj);
        traceOptions = {
            originNodeId: getObjectUniqueId(nodeObj),
            startHostId: hostUid,
            startCrossId: hostUid
        };
    }
    showFiberTraceFromCross(hostObj, cableId, fiberNumber, nodeObj, nodeConn.nodeConn, traceOptions);
}

/**
 * Только явная запись onuConnections / mediaConverterConnections.
 * НЕ ищем хост через incomingFiber+reachability — иначе подтягивается чужой кросс с «Прихода OLT».
 */
function findDirectOltEndpointAttachment(endpointUid, endpointType, assignmentProps) {
    if (!endpointUid || !Array.isArray(objects)) return null;
    var props = Array.isArray(assignmentProps) ? assignmentProps : [];
    var hits = [];

    for (var hi = 0; hi < objects.length; hi++) {
        var slot = objects[hi];
        if (!slot || !slot.properties || !isFiberHostType(slot.properties.get('type'))) continue;
        for (var pi = 0; pi < props.length; pi++) {
            var map = slot.properties.get(props[pi]) || {};
            var keys = Object.keys(map);
            for (var ki = 0; ki < keys.length; ki++) {
                var entry = map[keys[ki]];
                if (!entry) continue;
                var hitId = entry.onuId || entry.mediaConverterId || entry.id || null;
                if (!traceUidEq(hitId, endpointUid)) continue;
                var parsed = typeof parseFiberConnectionKey === 'function'
                    ? parseFiberConnectionKey(keys[ki])
                    : null;
                if (!parsed || !parsed.cableId || parsed.fiberNumber == null) continue;
                var cableExists = objects.some(function(c) {
                    return c.properties && c.properties.get('type') === 'cable' &&
                        c.properties.get('uniqueId') === parsed.cableId;
                });
                if (!cableExists) continue;
                hits.push({
                    host: slot,
                    cableId: parsed.cableId,
                    fiberNumber: parsed.fiberNumber,
                    hostType: slot.properties.get('type')
                });
            }
        }
    }
    if (!hits.length) return null;
    // Муфта/опора предпочтительнее кросса (кросс часто только логическая панель).
    for (var i = 0; i < hits.length; i++) {
        if (!isCrossLikeHostType(hits[i].hostType)) return hits[i];
    }
    return hits[0];
}

/** На хосте есть реальная активность жилы (сварка/ONU/сплиттер/патч), а не только fiberPorts/oltConnections. */
function hostHasMeaningfulFiberActivity(hostObj, cableId, fiberNumber, targetOnuId) {
    if (!hostObj || !hostObj.properties || cableId == null || fiberNumber == null) return false;
    if (targetOnuId) {
        var onuMap = hostObj.properties.get('onuConnections') || {};
        var onuKeys = Object.keys(onuMap);
        for (var oi = 0; oi < onuKeys.length; oi++) {
            var oe = onuMap[onuKeys[oi]];
            if (oe && traceUidEq(oe.onuId, targetOnuId)) return true;
        }
    }
    if (typeof getHostAssignment === 'function') {
        if (getHostAssignment(hostObj, 'onuConnections', cableId, fiberNumber)) return true;
        if (getHostAssignment(hostObj, 'splitterConnections', cableId, fiberNumber)) return true;
        if (getHostAssignment(hostObj, 'mediaConverterConnections', cableId, fiberNumber)) return true;
        if (getHostAssignment(hostObj, 'nodeConnections', cableId, fiberNumber)) return true;
    }
    if (typeof isFiberSplicedAtHost === 'function' && isFiberSplicedAtHost(hostObj, cableId, fiberNumber)) {
        return true;
    }
    if (isCrossLikeHostType(hostObj.properties.get('type')) &&
        typeof getCrossPortForFiber === 'function' && typeof getCrossPortPatch === 'function') {
        var portNum = getCrossPortForFiber(hostObj, cableId, fiberNumber);
        if (portNum != null && getCrossPortPatch(hostObj, portNum)) return true;
    }
    if (typeof findSplitterOutputAtHost === 'function' && findSplitterOutputAtHost(hostObj, cableId, fiberNumber)) {
        return true;
    }
    return false;
}

/**
 * Убрать из трассы OLT→… кросс/муфту сразу после oltPortConnection,
 * если на жиле нет реальной активности — только «логическая панель» / фантом прихода.
 */
function peelSpuriousOltAttachHostsFromPath(path, targetOnuId) {
    if (!path || path.length < 3) return path;
    var out = path.slice();
    var guard = 0;
    while (guard++ < 8) {
        var oltLinkIdx = -1;
        for (var i = 0; i < out.length; i++) {
            if (out[i] && out[i].type === 'oltPortConnection') {
                oltLinkIdx = i;
                break;
            }
        }
        if (oltLinkIdx < 0 || oltLinkIdx + 1 >= out.length) break;
        var link = out[oltLinkIdx];
        var nextIdx = oltLinkIdx + 1;
        /* Логический порт без кабеля: кабель-шаг без реального cableId — тоже фантом */
        while (out[nextIdx] && out[nextIdx].type === 'cable' && !out[nextIdx].cable && !out[nextIdx].cableId) {
            out.splice(nextIdx, 1);
        }
        var hostStep = out[nextIdx];
        if (!hostStep || hostStep.type !== 'object' || !hostStep.object) break;
        var hostType = hostStep.objectType || (hostStep.object.properties && hostStep.object.properties.get('type'));
        if (!isFiberHostType(hostType)) break;
        var cableId = link.cableId;
        var fiberNumber = link.fiberNumber;
        /* Есть продолжение ствола (кабель / кросс / сплиттер) — хост часть трассы, не фантом */
        var afterHost = out.slice(nextIdx + 1);
        var hasDownstreamTrunk = afterHost.some(function(s) {
            if (!s) return false;
            if (s.type === 'cable' || s.type === 'connection' || s.type === 'splitterConnection' ||
                s.type === 'splitterOutputToHost' || s.type === 'splitterOutputToSplitter') {
                return true;
            }
            if (s.type === 'object' && s.objectType &&
                s.objectType !== 'onu' && s.objectType !== 'mediaConverter' && s.objectType !== 'olt') {
                return true;
            }
            return false;
        });
        if (hasDownstreamTrunk) break;
        /* Нет feeder-кабеля — хост после OLT только логическая панель */
        var logicalOnly = cableId == null || fiberNumber == null;
        if (!logicalOnly && hostHasMeaningfulFiberActivity(hostStep.object, cableId, fiberNumber, targetOnuId)) {
            break;
        }
        out.splice(nextIdx, 1);
        while (out[nextIdx] && out[nextIdx].type === 'object' && out[nextIdx].object &&
            getObjectUniqueId(out[nextIdx].object) === getObjectUniqueId(hostStep.object)) {
            out.splice(nextIdx, 1);
        }
    }
    return out;
}

/** Прямой логический путь OLT → ONU/МК без чужих кроссов и «Прихода». */
function buildDirectOltEndpointTracePath(oltObj, portNumber, endpointObj, endpointType) {
    if (!oltObj || !endpointObj) return null;
    var oltName = oltObj.properties.get('name') || 'OLT';
    var endName = endpointObj.properties.get('name') ||
        (endpointType === 'mediaConverter' ? 'Медиаконвертер' : 'ONU');
    var portLabel = typeof getOltPortLabel === 'function' ? getOltPortLabel(oltObj, portNumber) : '';
    var path = [{
        type: 'start',
        objectType: 'olt',
        objectName: oltName,
        object: oltObj,
        port: portNumber != null ? portNumber : null
    }, {
        type: 'oltPortConnection',
        cableId: null,
        fiberNumber: 1,
        oltName: oltName,
        portNumber: portNumber,
        portLabel: portLabel,
        incoming: false,
        olt: oltObj
    }];
    if (endpointType === 'mediaConverter') {
        path.push({
            type: 'object',
            objectType: 'mediaConverter',
            objectName: endName,
            object: endpointObj
        });
    } else {
        path.push({
            type: 'onuConnection',
            cableId: null,
            fiberNumber: 1,
            onuName: endName,
            onu: endpointObj,
            routeIds: []
        });
        path.push({
            type: 'object',
            objectType: 'onu',
            objectName: endName,
            object: endpointObj
        });
    }
    return path;
}

function showDirectOltPortEndpointTrace(oltObj, oltName, portNumber, endpointObj, endpointType) {
    var portLabel = getOltPortLabel(oltObj, portNumber);
    var endName = endpointObj
        ? (endpointObj.properties.get('name') || (endpointType === 'mediaConverter' ? 'МК' : 'ONU'))
        : (endpointType === 'mediaConverter' ? 'МК' : 'ONU');
    if (!endpointObj) {
        openFiberTraceModal({
            title: 'Трассировка от OLT',
            subtitle: formatOltPortDisplay(portNumber, portLabel, true) + ' · ' + (oltName || 'OLT'),
            bodyHtml: '<p class="trace-intro">OLT «' + escapeHtml(oltName || 'OLT') + '», ' +
                escapeHtml(formatOltPortDisplay(portNumber, portLabel)) + ' → «' + escapeHtml(endName) + '»</p>'
        });
        return;
    }
    var path = buildDirectOltEndpointTracePath(oltObj, portNumber, endpointObj, endpointType || 'onu');
    if (!path) return;
    var bodyHtml = '<p class="trace-intro">OLT «' + escapeHtml(oltName || 'OLT') + '», ' +
        escapeHtml(formatOltPortDisplay(portNumber, portLabel)) +
        ' → «' + escapeHtml(endName) + '» (прямое назначение порта)</p>';
    var rendered = typeof renderOnePathToTraceHtml === 'function'
        ? renderOnePathToTraceHtml(path, 1)
        : { html: '', nextStepNumber: 2 };
    bodyHtml += '<div class="trace-branch-block" data-branch-index="0">' + rendered.html + '</div>';
    bodyHtml = (typeof appendFiberTraceExtrasHtmlAsync === 'function')
        ? null
        : ((typeof appendFiberTraceExtrasHtml === 'function')
            ? appendFiberTraceExtrasHtml(bodyHtml, [path])
            : bodyHtml + ((window.FiberTrace && FiberTrace.buildTraceActionsHtml) ? FiberTrace.buildTraceActionsHtml() : ''));
    if (typeof appendFiberTraceExtrasHtmlAsync === 'function') {
        runFiberTraceWithLoading({
            title: 'Трассировка от OLT',
            subtitle: formatOltPortDisplay(portNumber, portLabel, true) + ' · ' + (oltName || 'OLT')
        }, function(ctl) {
            return (async function() {
                var html = '<p class="trace-intro">OLT «' + escapeHtml(oltName || 'OLT') + '», ' +
                    escapeHtml(formatOltPortDisplay(portNumber, portLabel)) +
                    ' → «' + escapeHtml(endName) + '» (прямое назначение порта)</p>';
                html += '<div class="trace-branch-block" data-branch-index="0">' + rendered.html + '</div>';
                html = await appendFiberTraceExtrasHtmlAsync(html, [path], ctl);
                if (ctl && ctl.isCancelled && ctl.isCancelled()) return;
                openFiberTraceModal({
                    title: 'Трассировка от OLT',
                    subtitle: formatOltPortDisplay(portNumber, portLabel, true) + ' · ' + (oltName || 'OLT'),
                    bodyHtml: html
                });
            })();
        });
        return;
    }
    openFiberTraceModal({
        title: 'Трассировка от OLT',
        subtitle: formatOltPortDisplay(portNumber, portLabel, true) + ' · ' + (oltName || 'OLT'),
        bodyHtml: bodyHtml,
        paths: [path]
    });
}

/**
 * GPON ODF: с порта/жилы feeder на кроссе найти исходящую жилу
 * (mate / сварка / перемычка / единственный разумный trunk на панели).
 */
function findGponCrossPanelOutbound(crossObj, inCableId, inFiberNumber) {
    if (!crossObj || !crossObj.properties || !isCrossLikeHostType(crossObj.properties.get('type'))) {
        return [];
    }
    if (inCableId == null || inFiberNumber == null) return [];
    var seen = {};
    var out = [];
    function pushOut(cableId, fiberNumber, score, via) {
        if (cableId == null || fiberNumber == null) return;
        if (String(cableId) === String(inCableId) && Number(fiberNumber) === Number(inFiberNumber)) return;
        var key = String(cableId) + '-' + Number(fiberNumber);
        if (seen[key]) {
            if (score > seen[key].score) seen[key].score = score;
            return;
        }
        var entry = { cableId: cableId, fiberNumber: Number(fiberNumber), score: score, via: via || 'panel' };
        seen[key] = entry;
        out.push(entry);
    }

    if (typeof getCrossPortMateFibers === 'function') {
        (getCrossPortMateFibers(crossObj, inCableId, inFiberNumber) || []).forEach(function(m) {
            pushOut(m.cableId, m.fiberNumber, 50, 'mate');
        });
    }
    if (typeof getSplicedFiberGroup === 'function') {
        (getSplicedFiberGroup(crossObj, inCableId, inFiberNumber) || []).forEach(function(g) {
            if (!g) return;
            pushOut(g.cableId, g.fiberNumber, 60, 'splice');
        });
    } else {
        var conns = crossObj.properties.get('fiberConnections') || [];
        var inFn = Number(inFiberNumber);
        conns.forEach(function(c) {
            if (!c || !c.from || !c.to) return;
            if (String(c.from.cableId) === String(inCableId) && Number(c.from.fiberNumber) === inFn) {
                pushOut(c.to.cableId, c.to.fiberNumber, 60, 'splice');
            } else if (String(c.to.cableId) === String(inCableId) && Number(c.to.fiberNumber) === inFn) {
                pushOut(c.from.cableId, c.from.fiberNumber, 60, 'splice');
            }
        });
    }

    var inPort = typeof getCrossPortForFiber === 'function'
        ? getCrossPortForFiber(crossObj, inCableId, inFiberNumber)
        : null;
    if (inPort != null && typeof getCrossPortPatch === 'function') {
        var patch = getCrossPortPatch(crossObj, inPort);
        if (patch && typeof getCrossPortFiberKeys === 'function') {
            var targetCross = typeof resolveCrossPortPatchHost === 'function'
                ? resolveCrossPortPatchHost(patch.crossId)
                : null;
            var keysHost = targetCross || crossObj;
            (getCrossPortFiberKeys(keysHost, patch.port) || []).forEach(function(fk) {
                var parsed = typeof parseFiberPortKey === 'function' ? parseFiberPortKey(fk) : null;
                if (parsed) pushOut(parsed.cableId, parsed.fiberNumber, 90, patch.intra ? 'intra-patch' : 'patch');
            });
        }
    }

    /* Эвристика панели: другие порты с жилами, уходящими не в OLT */
    var fiberPorts = crossObj.properties.get('fiberPorts') || {};
    Object.keys(fiberPorts).forEach(function(key) {
        var parsed = typeof parseFiberPortKey === 'function' ? parseFiberPortKey(key) : null;
        if (!parsed) return;
        if (String(parsed.cableId) === String(inCableId) && Number(parsed.fiberNumber) === Number(inFiberNumber)) return;
        var score = 10;
        var cable = objects.find(function(c) {
            return c.properties && c.properties.get('type') === 'cable' &&
                c.properties.get('uniqueId') === parsed.cableId;
        });
        if (!cable) return;
        var other = typeof getOtherEndOfCable === 'function'
            ? getOtherEndOfCable(cable, crossObj)
            : null;
        if (other && other.properties && other.properties.get('type') === 'olt') return;
        if (typeof getHostAssignment === 'function') {
            if (getHostAssignment(crossObj, 'splitterConnections', parsed.cableId, parsed.fiberNumber)) score += 100;
            if (getHostAssignment(crossObj, 'onuConnections', parsed.cableId, parsed.fiberNumber)) score += 40;
        }
        if (typeof findSplitterOnHostFiber === 'function') {
            var spHere = findSplitterOnHostFiber(crossObj, parsed.cableId, parsed.fiberNumber, null);
            if (spHere && spHere.splitter) score += 140;
        }
        if (other && other.properties && isFiberHostType(other.properties.get('type'))) {
            score += 25;
            if (typeof getHostAssignment === 'function') {
                if (getHostAssignment(other, 'splitterConnections', parsed.cableId, parsed.fiberNumber)) score += 120;
                if (getHostAssignment(other, 'onuConnections', parsed.cableId, parsed.fiberNumber)) score += 50;
            }
            if (typeof findSplitterOnHostFiber === 'function') {
                var sp = findSplitterOnHostFiber(other, parsed.cableId, parsed.fiberNumber, null);
                if (sp && sp.splitter) score += 120;
            }
        }
        pushOut(parsed.cableId, parsed.fiberNumber, score, 'panel-fiber');
    });

    out.sort(function(a, b) { return b.score - a.score; });
    return out;
}

/**
 * Все физические точки входа PON в сеть: oltConnections, кабели от OLT, assignment.
 * Нужно, чтобы логическое onuId на порту не подменяло реальный GPON-ствол.
 */
function findAllOltPortFeederStarts(oltObj, portNumber) {
    if (!oltObj || !Array.isArray(objects)) return [];
    var oltUid = getObjectUniqueId(oltObj);
    var portNum = portNumber != null ? parseInt(portNumber, 10) : null;
    var seen = {};
    var starts = [];

    function addStart(host, cableId, fiberNumber, score, via) {
        if (!host || !host.properties || cableId == null || fiberNumber == null) return;
        if (!isFiberHostType(host.properties.get('type')) && host.properties.get('type') !== 'olt') return;
        var cable = objects.find(function(c) {
            return c.properties && c.properties.get('type') === 'cable' &&
                c.properties.get('uniqueId') === cableId;
        });
        if (!cable) return;
        var key = getObjectUniqueId(host) + '|' + cableId + '|' + Number(fiberNumber);
        if (seen[key]) {
            if (score > seen[key].score) seen[key].score = score;
            return;
        }
        var entry = {
            host: host,
            cableId: cableId,
            fiberNumber: Number(fiberNumber),
            score: score || 0,
            via: via || 'feeder'
        };
        /* Бонус: с панели кросса есть куда уйти / сплиттер дальше */
        if (isCrossLikeHostType(host.properties.get('type')) &&
            typeof findGponCrossPanelOutbound === 'function') {
            var outs = findGponCrossPanelOutbound(host, cableId, fiberNumber) || [];
            if (outs.length && outs[0].score >= 25) entry.score += 80 + Math.min(100, outs[0].score);
        }
        if (typeof getHostAssignment === 'function' &&
            getHostAssignment(host, 'splitterConnections', cableId, fiberNumber)) {
            entry.score += 150;
        }
        seen[key] = entry;
        starts.push(entry);
    }

    var ass = (oltObj.properties.get('portAssignments') || {})[String(portNumber)] || null;
    if (ass && ass.cableId != null && ass.fiberNumber != null) {
        var assHost = null;
        if (ass.crossId) {
            assHost = objects.find(function(o) {
                return o.properties && isCrossLikeHostType(o.properties.get('type')) &&
                    traceUidEq(getObjectUniqueId(o), ass.crossId);
            }) || null;
        }
        if (!assHost && typeof resolveOltTraceStartObject === 'function') {
            assHost = resolveOltTraceStartObject(oltObj, ass.cableId, ass.fiberNumber);
        }
        if (assHost) addStart(assHost, ass.cableId, ass.fiberNumber, 200, 'assignment');
    }

    objects.forEach(function(slot) {
        if (!slot || !slot.properties || !isFiberHostType(slot.properties.get('type'))) return;
        var map = slot.properties.get('oltConnections') || {};
        Object.keys(map).forEach(function(key) {
            var conn = map[key];
            if (!conn || !traceUidEq(conn.oltId, oltUid)) return;
            if (conn.incoming) return;
            if (portNum != null && conn.portNumber != null && Number(conn.portNumber) !== portNum) return;
            var parsed = typeof parseFiberConnectionKey === 'function'
                ? parseFiberConnectionKey(key)
                : null;
            if (!parsed || parsed.cableId == null || parsed.fiberNumber == null) return;
            var score = 120;
            if (portNum != null && Number(conn.portNumber) === portNum) score += 40;
            addStart(slot, parsed.cableId, parsed.fiberNumber, score, 'oltConnections');
        });
    });

    objects.forEach(function(cab) {
        if (!cab || !cab.properties || cab.properties.get('type') !== 'cable') return;
        var fromObj = cab.properties.get('from');
        var toObj = cab.properties.get('to');
        var matchPt = typeof traceRouteObjectsMatch === 'function'
            ? traceRouteObjectsMatch
            : function(a, b) {
                return a && b && getObjectUniqueId(a) === getObjectUniqueId(b);
            };
        var oltAtFrom = matchPt(fromObj, oltObj);
        var oltAtTo = matchPt(toObj, oltObj);
        if (!oltAtFrom && !oltAtTo) return;
        var host = oltAtFrom ? toObj : fromObj;
        if (!host || !host.properties || !isFiberHostType(host.properties.get('type'))) return;
        var cableId = cab.properties.get('uniqueId');
        var fiberCount = typeof getFiberCount === 'function' ? (getFiberCount(cab) || 1) : 1;
        /* Feeder PON обычно 1 жила; иначе берём ж1 */
        addStart(host, cableId, 1, fiberCount === 1 ? 100 : 60, 'olt-cable');
    });

    starts.sort(function(a, b) { return b.score - a.score; });
    return starts;
}

function pathLooksLikeCollapsedOltOnu(path) {
    if (!path || path.length < 2) return true;
    var hosts = [];
    path.forEach(function(it) {
        if (!it) return;
        if (it.type === 'start' || it.type === 'object') {
            if (it.objectType === 'support' || it.objectType === 'attachment' ||
                it.objectType === 'manhole') return;
            hosts.push(it.objectType);
        }
    });
    var hasSplitter = hosts.indexOf('splitter') >= 0;
    var hasCross = hosts.indexOf('cross') >= 0 || hosts.indexOf('sleeve') >= 0 ||
        hosts.indexOf('spliceCassette') >= 0;
    if (hasSplitter || (hasCross && hosts.length >= 3)) return false;
    var onlyOltOnu = hosts.every(function(t) {
        return t === 'olt' || t === 'onu' || t === 'mediaConverter';
    });
    return onlyOltOnu;
}

/**
 * Старт трассировки PON-порта по физическому feeder (кросс/кабель).
 * Без targetOnu — нужны все ветки сплиттера (2+ ONU), а не схлопывание в один конец.
 */
function startOltPortFeederTrace(oltObj, oltName, portNumber, startHost, cableId, fiberNumber) {
    if (!oltObj || !startHost || cableId == null || fiberNumber == null) return false;
    var cable = objects.find(function(c) {
        return c.properties && c.properties.get('type') === 'cable' &&
            c.properties.get('uniqueId') === cableId;
    });
    if (!cable) return false;
    var opts = { traceTowardOnu: true, expandAllSplitterBranches: true };
    var biasPrev = findOltTraceBiasPrevious(startHost, cableId, fiberNumber, oltObj);
    if (biasPrev) opts.initialPreviousObject = biasPrev;
    showFiberTraceFromOLTPort(
        oltObj, oltName, portNumber, startHost, cableId, fiberNumber, opts, null
    );
    return true;
}

function traceFromOLTPort(oltObj, portNumber) {
    if (!oltObj || !oltObj.properties || portNumber == null) return;
    // Сначала подчистить устаревшие назначения (жила снята с кросса и т.п.)
    if (typeof syncOltLogicalState === 'function') {
        syncOltLogicalState(oltObj, { save: true });
    }
    if (typeof notifyOltFiberAssignmentChanged === 'function') {
        notifyOltFiberAssignmentChanged();
    }
    const portAssignments = oltObj.properties.get('portAssignments') || {};
    const ass = portAssignments[String(portNumber)];
    if (!ass) {
        showWarning('На этот порт нет назначения. Информация обновлена.', 'Данные устарели');
        if (currentModalObject && currentModalObject.properties && currentModalObject.properties.get('type') === 'olt') {
            showObjectInfo(currentModalObject);
        }
        return;
    }
    const oltName = oltObj.properties.get('name') || 'OLT';

    /*
     * 0) Любой физический feeder этого PON (oltConnections / кабель от OLT / assignment).
     * Логическое onuId на порту НЕ должно давать схему OLT→ONU в обход кроссов и сплиттера.
     */
    var physicalStarts = findAllOltPortFeederStarts(oltObj, portNumber);
    if (physicalStarts.length) {
        var best = physicalStarts[0];
        if (startOltPortFeederTrace(oltObj, oltName, portNumber, best.host, best.cableId, best.fiberNumber)) {
            return;
        }
    }

    /* 1) Физический feeder на кросс — главный путь GPON (OLT→кросс→кабель→сплиттер→ONU) */
    if (ass.crossId != null && ass.crossPort != null) {
        if (typeof isOltPortCrossConnected === 'function' && !isOltPortCrossConnected(oltObj, portNumber)) {
            showWarning('Связь PON-порта с кроссом разорвана (жила больше не на порту). Назначение снято.', 'Данные устарели');
            if (typeof syncOltLogicalState === 'function') syncOltLogicalState(oltObj, { save: true });
            if (currentModalObject && currentModalObject.properties && currentModalObject.properties.get('type') === 'olt') {
                showObjectInfo(currentModalObject);
            }
            return;
        }
        const cross = objects.find(function(o) {
            return o.properties && isCrossLikeHostType(o.properties.get('type')) &&
                traceUidEq(getObjectUniqueId(o), ass.crossId);
        });
        if (!cross) {
            showError('Кросс подключения не найден. Информация обновлена.', 'Данные устарели');
            if (currentModalObject && currentModalObject.properties && currentModalObject.properties.get('type') === 'olt') {
                showObjectInfo(currentModalObject);
            }
            return;
        }
        var traceFiberKey = fiberConnKey(ass.cableId, ass.fiberNumber);
        var portFiberKeys = typeof getCrossPortFiberKeys === 'function'
            ? getCrossPortFiberKeys(cross, ass.crossPort)
            : [];
        if (portFiberKeys.length && portFiberKeys.indexOf(traceFiberKey) < 0) {
            showWarning('Жила назначения больше не на порту кросса. Обновите подключение PON.', 'Данные устарели');
            if (typeof syncOltLogicalState === 'function') syncOltLogicalState(oltObj, { save: true });
            if (currentModalObject && currentModalObject.properties && currentModalObject.properties.get('type') === 'olt') {
                showObjectInfo(currentModalObject);
            }
            return;
        }
        if (!startOltPortFeederTrace(oltObj, oltName, portNumber, cross, ass.cableId, ass.fiberNumber)) {
            showError('Кабель назначения PON удалён. Информация обновлена.', 'Данные устарели');
            if (typeof syncOltLogicalState === 'function') syncOltLogicalState(oltObj, { save: true });
            if (currentModalObject && currentModalObject.properties && currentModalObject.properties.get('type') === 'olt') {
                showObjectInfo(currentModalObject);
            }
        }
        return;
    }

    /* 2) Feeder-кабель без явного crossPort (прокладка OLT→муфта/кросс) */
    if (ass.cableId != null && ass.fiberNumber != null && !ass.onuId && !ass.mediaConverterId) {
        const cable = objects.find(function(c) {
            return c.properties && c.properties.get('type') === 'cable' &&
                c.properties.get('uniqueId') === ass.cableId;
        });
        if (!cable) {
            showError('Кабель был удалён. Информация обновлена.', 'Данные устарели');
            if (currentModalObject && currentModalObject.properties && currentModalObject.properties.get('type') === 'olt') {
                showObjectInfo(currentModalObject);
            }
            return;
        }
        var startHostDirect = resolveOltTraceStartObject(oltObj, ass.cableId, ass.fiberNumber);
        if (!startHostDirect) {
            var oltInCabinet = typeof getObjectCabinetId === 'function' && getObjectCabinetId(oltObj);
            if (oltInCabinet) {
                showError('Не найдена точка трассировки в ящике для порта OLT.', 'Трассировка');
                if (currentModalObject && currentModalObject.properties && currentModalObject.properties.get('type') === 'olt') {
                    showObjectInfo(currentModalObject);
                }
                return;
            }
            startHostDirect = oltObj;
        }
        startOltPortFeederTrace(oltObj, oltName, portNumber, startHostDirect, ass.cableId, ass.fiberNumber);
        return;
    }

    /* 3) Логический ONU: ищем сплиттер/сеть; прямой OLT→ONU — только если сети нет совсем */
    if (ass.onuId) {
        var onu = getMapObjectByUid(ass.onuId, 'onu');
        var onuUid = onu ? getObjectUniqueId(onu) : ass.onuId;

        /* ONU на выходе сплиттера → ствол от входа сплиттера (и вверх к OLT через prepend) */
        var spHits = typeof findSplitterOutputsForOnu === 'function' ? findSplitterOutputsForOnu(onuUid) : [];
        for (var shi = 0; shi < spHits.length; shi++) {
            var sp = spHits[shi] && spHits[shi].splitter;
            if (!sp) continue;
            if (typeof syncSplitterInputFromHost === 'function') syncSplitterInputFromHost(sp);
            var hostIn = typeof getSplitterHostInputFiber === 'function' ? getSplitterHostInputFiber(sp) : null;
            if (!hostIn || !hostIn.hostObj || !hostIn.cableId || hostIn.fiberNumber == null) continue;
            /* Всегда пробуем: порт явно указывает на это ONU */
            if (startOltPortFeederTrace(oltObj, oltName, portNumber, hostIn.hostObj, hostIn.cableId, hostIn.fiberNumber)) {
                return;
            }
        }

        /* Подняться от хоста ONU к любому feeder OLT на карте */
        var onuAttach = findDirectOltEndpointAttachment(onuUid, 'onu', ['onuConnections']);
        if (onuAttach && onuAttach.host) {
            var againStarts = findAllOltPortFeederStarts(oltObj, portNumber);
            for (var asi = 0; asi < againStarts.length; asi++) {
                if (startOltPortFeederTrace(
                    oltObj, oltName, portNumber,
                    againStarts[asi].host, againStarts[asi].cableId, againStarts[asi].fiberNumber
                )) {
                    return;
                }
            }
            if (onuAttach.cableId != null && onuAttach.fiberNumber != null &&
                startOltPortFeederTrace(oltObj, oltName, portNumber, onuAttach.host, onuAttach.cableId, onuAttach.fiberNumber)) {
                return;
            }
        }

        var onuInc = onu && onu.properties ? onu.properties.get('incomingFiber') : null;
        if (onuInc && onuInc.cableId && onuInc.fiberNumber != null) {
            var dropCableOk = objects.some(function(c) {
                return c.properties && c.properties.get('type') === 'cable' &&
                    c.properties.get('uniqueId') === onuInc.cableId;
            });
            if (dropCableOk) {
                var dropHost = resolveOltTraceStartObject(oltObj, onuInc.cableId, onuInc.fiberNumber) || oltObj;
                if (startOltPortFeederTrace(oltObj, oltName, portNumber, dropHost, onuInc.cableId, onuInc.fiberNumber)) {
                    return;
                }
            }
        }

        /* Прямой путь только если на карте нет feeder-кабелей этого OLT */
        if (!findAllOltPortFeederStarts(oltObj, portNumber).length) {
            showDirectOltPortEndpointTrace(oltObj, oltName, portNumber, onu, 'onu');
        } else if (typeof showWarning === 'function') {
            showWarning(
                'PON-порт назначен на ONU логически, но есть кабели от OLT. Проверьте привязку порта к кроссу и перемычку ODF.',
                'Трассировка GPON'
            );
            var lastTry = findAllOltPortFeederStarts(oltObj, portNumber)[0];
            if (lastTry) {
                startOltPortFeederTrace(oltObj, oltName, portNumber, lastTry.host, lastTry.cableId, lastTry.fiberNumber);
            }
        }
        return;
    }
    if (ass.mediaConverterId) {
        var mc = getMapObjectByUid(ass.mediaConverterId, 'mediaConverter');
        var mcUid = mc ? getObjectUniqueId(mc) : ass.mediaConverterId;
        if (ass.cableId != null && ass.fiberNumber != null) {
            var mcFeeder = resolveOltTraceStartObject(oltObj, ass.cableId, ass.fiberNumber);
            if (mcFeeder && startOltPortFeederTrace(oltObj, oltName, portNumber, mcFeeder, ass.cableId, ass.fiberNumber)) {
                return;
            }
        }
        var mcAttach = findDirectOltEndpointAttachment(mcUid, 'mediaConverter', ['mediaConverterConnections']);
        if (mcAttach && mcAttach.host && mcAttach.cableId != null && mcAttach.fiberNumber != null) {
            showFiberTraceFromOLTPort(
                oltObj, oltName, portNumber,
                mcAttach.host, mcAttach.cableId, mcAttach.fiberNumber,
                { expandAllSplitterBranches: true }, null
            );
            return;
        }
        showDirectOltPortEndpointTrace(oltObj, oltName, portNumber, mc, 'mediaConverter');
        return;
    }

    showWarning('На этот порт нет назначения. Информация обновлена.', 'Данные устарели');
    if (currentModalObject && currentModalObject.properties && currentModalObject.properties.get('type') === 'olt') {
        showObjectInfo(currentModalObject);
    }
}

function getObjectMapCoordinates(obj) {
    if (!obj) return null;
    if (typeof getObjectRoutingCoords === 'function') {
        var routed = getObjectRoutingCoords(obj);
        if (routed && routed.length >= 2 && !Array.isArray(routed[0])) {
            var rLat = Number(routed[0]);
            var rLon = Number(routed[1]);
            if (Number.isFinite(rLat) && Number.isFinite(rLon)) return [rLat, rLon];
        }
    }
    if (!obj.geometry) return null;
    try {
        var coords = obj.geometry.getCoordinates();
        if (!coords || coords.length < 2 || Array.isArray(coords[0])) return null;
        var lat = Number(coords[0]);
        var lon = Number(coords[1]);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
        return [lat, lon];
    } catch (e) {
        return null;
    }
}

function buildObjectCoordsShowBtnHtml(obj, opts) {
    opts = opts || {};
    var coords = getObjectMapCoordinates(obj);
    if (!coords) return '';
    var uid = getObjectUniqueId(obj);
    var attrs = uid
        ? ' data-object-id="' + escapeHtml(uid) + '"'
        : ' data-lat="' + coords[0].toFixed(6) + '" data-lon="' + coords[1].toFixed(6) + '"';
    var extraClass = (opts.iconOnly ? ' object-coords-show-btn--icon-only' : '') +
        (opts.subtle !== false ? ' object-coords-show-btn--subtle' : '');
    var label = opts.iconOnly ? '' : '<span class="object-coords-show-btn-text">На карте</span>';
    return '<button type="button" class="object-coords-show-btn' + extraClass + '"' + attrs +
        ' title="Показать на карте" aria-label="Показать на карте">' +
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
        '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>' +
        label + '</button>';
}

function buildObjectCoordsInlineHtml(obj, opts) {
    opts = opts || {};
    var coords = getObjectMapCoordinates(obj);
    if (!coords) return '';
    var lat = coords[0].toFixed(6);
    var lon = coords[1].toFixed(6);
    var extraClass = opts.compact ? ' object-coords-inline--compact' : '';
    var html = '<div class="object-coords-inline' + extraClass + '">';
    if (opts.showLabel !== false) {
        html += '<span class="object-coords-inline-label">Координаты</span>';
    }
    html += '<span class="object-coords-inline-value" title="Широта, долгота">' + lat + ', ' + lon + '</span>';
    html += buildObjectCoordsShowBtnHtml(obj, { iconOnly: true, subtle: opts.subtle });
    html += '</div>';
    return html;
}

function buildObjectCoordsStatsHtml(obj) {
    return buildObjectCoordsInlineHtml(obj);
}

function buildObjectCoordsSectionHtml(obj) {
    var coords = getObjectMapCoordinates(obj);
    if (!coords) return '';
    return '<section class="object-card-section object-card-section--coords">' +
        buildObjectCoordsInlineHtml(obj, { compact: true }) +
        '</section>';
}

function attachObjectCoordsSectionHandlers(container) {
    if (!container) return;
    container.querySelectorAll('.object-coords-show-btn').forEach(function(btn) {
        if (btn._coordsShowBound) return;
        btn._coordsShowBound = true;
        btn.addEventListener('click', function(e) {
            e.stopPropagation();
            var uid = btn.getAttribute('data-object-id');
            if (uid && typeof showObjectOnMap === 'function') {
                showObjectOnMap(uid);
                return;
            }
            var lat = parseFloat(btn.getAttribute('data-lat'));
            var lon = parseFloat(btn.getAttribute('data-lon'));
            if (Number.isFinite(lat) && Number.isFinite(lon) && typeof showPlacementCoordsOnMap === 'function') {
                showPlacementCoordsOnMap([lat, lon]);
            }
        });
    });
}

function showObjectOnMap(uniqueId) {
    clearShowOnMapHighlight();
    var obj = objects.find(function(o) {
        return o.properties && o.properties.get('uniqueId') === uniqueId;
    });
    if (!obj) {
        showWarning('Объект не найден на карте', 'Навигация');
        return;
    }
    var coords = null;
    var objType = obj.properties.get('type');
    if (objType === 'cable') {
        var geometry = obj.geometry;
        if (geometry && geometry.getCoordinates) {
            var cableCoords = geometry.getCoordinates();
            if (cableCoords && cableCoords.length > 0) {
                var midIdx = Math.floor(cableCoords.length / 2);
                coords = cableCoords[midIdx];
            }
        }
    } else {
        coords = obj.geometry.getCoordinates();
    }
    if (!coords) {
        showWarning('Не удалось получить координаты объекта', 'Навигация');
        return;
    }
    myMap.setCenter(coords, 21, { duration: typeof mapMotionDuration === 'function' ? mapMotionDuration(300) : 300 });
    if (objType !== 'cable') {
        var originalPreset = obj.options.get('preset');
        obj.options.set('preset', 'islands#redCircleDotIcon');
        var tid = setTimeout(function() {
            clearShowOnMapHighlight();
        }, 2000);
        showOnMapHighlightState = { obj: obj, originalOptions: { preset: originalPreset }, timeoutId: tid, isCable: false };
    } else {
        var originalColor = obj.options.get('strokeColor');
        var originalWidth = obj.options.get('strokeWidth');
        obj.options.set('strokeColor', '#ff0000');
        obj.options.set('strokeWidth', 5);
        var tid = setTimeout(function() {
            clearShowOnMapHighlight();
        }, 2000);
        showOnMapHighlightState = { obj: obj, originalOptions: { strokeColor: originalColor, strokeWidth: originalWidth }, timeoutId: tid, isCable: true };
    }
}

function attachTraceShowOnMapHandlers(container) {
    var buttons = container.querySelectorAll('.trace-show-on-map-btn');
    buttons.forEach(function(btn) {
        btn.addEventListener('click', function(e) {
            e.stopPropagation();
            var objId = btn.getAttribute('data-object-id');
            if (objId) {
                showObjectOnMap(objId);
            }
        });
    });
}

function renderOnePathToTraceHtml(path, startStepNumber) {
    if (window.FiberTrace && FiberTrace.renderCompactPathHtml) {
        return FiberTrace.renderCompactPathHtml(path, startStepNumber);
    }
    var stepNumber = startStepNumber;
    var html = '';
    var enrichedPath = (window.FiberTrace && FiberTrace.enrichPathWithLengths) ? FiberTrace.enrichPathWithLengths(path) : path;
    var displayPath = (window.FiberTrace && FiberTrace.compressPathForDisplay) ? FiberTrace.compressPathForDisplay(enrichedPath) : enrichedPath;
    if (window.FiberTrace && FiberTrace.renderPathStatusHtml) {
        html += FiberTrace.renderPathStatusHtml(path);
    }
    displayPath.forEach(function(item) {
        var objUniqueId = item.object ? getObjectUniqueId(item.object) : null;
        var showOnMapBtn = objUniqueId ? '<button type="button" class="trace-show-on-map-btn" data-object-id="' + escapeHtml(objUniqueId) + '" style="margin-left: 8px; padding: 4px 8px; background: #3b82f6; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 0.7rem; font-weight: 600; white-space: nowrap;" title="Показать на карте">📍</button>' : '';
        var traceIcon = (window.FiberTrace && FiberTrace.getObjectIcon) ? FiberTrace.getObjectIcon(item.objectType) : '📍';

                if (item.type === 'start') {
            var portBadge = (item.objectType === 'cross' && item.port) ? ' <span class="trace-port-badge">Порт ' + escapeHtml(String(item.port)) + '</span>' : '';
            var reserveBadge = (item.reserveM != null && item.reserveM > 0) ? ' <span class="trace-item-reserve">+' + item.reserveM + ' м</span>' : '';
            html += '<div class="trace-step-row"><span class="trace-step-num trace-step-num-start">' + stepNumber + '</span><div class="trace-path-block trace-path-start"><div><span>' + traceIcon + ' ' + escapeHtml(item.objectName) + '</span>' + portBadge + reserveBadge + '<span class="trace-path-muted"> (' + getObjectTypeName(item.objectType) + ')</span></div>' + showOnMapBtn + '</div></div>';
            stepNumber++;
        } else if (item.type === 'object') {
            portBadge = (item.objectType === 'cross' && item.port) ? ' <span class="trace-port-badge">Порт ' + escapeHtml(String(item.port)) + '</span>' : '';
            var reserveBadgeObj = (item.reserveM != null && item.reserveM > 0) ? ' <span class="trace-item-reserve">+' + item.reserveM + ' м</span>' : '';
            var wpMuted = (window.FiberTrace && FiberTrace.isWaypointType(item.objectType)) ? ' trace-path-block--waypoint' : '';
            html += '<div class="trace-step-row"><span class="trace-step-num trace-step-num-object">' + stepNumber + '</span><div class="trace-path-block trace-path-object' + wpMuted + '"><div><span>' + traceIcon + ' ' + escapeHtml(item.objectName) + '</span>' + portBadge + reserveBadgeObj + '<span class="trace-path-muted"> (' + getObjectTypeName(item.objectType) + ')</span></div>' + showOnMapBtn + '</div></div>';
            stepNumber++;
        } else if (item.type === 'onuConnection') {
            var onuConnObjId = item.onu ? getObjectUniqueId(item.onu) : null;
            var onuConnShowBtn = onuConnObjId ? '<button type="button" class="trace-show-on-map-btn" data-object-id="' + escapeHtml(onuConnObjId) + '" style="margin-left: 8px; padding: 4px 8px; background: #3b82f6; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 0.7rem; font-weight: 600; white-space: nowrap;" title="Показать на карте">📍</button>' : '';
            html += '<div class="trace-step-row"><span class="trace-step-num trace-step-num-object">🔌</span><div class="trace-path-block trace-path-object"><span>🔌 Вывод на ONU: Волокно ' + item.fiberNumber + ' → ' + escapeHtml(item.onuName) + '</span>' + onuConnShowBtn + '</div></div>';
            stepNumber++;
        } else if (item.type === 'mediaConverterConnection') {
            var mcConnObjId = item.mediaConverter ? getObjectUniqueId(item.mediaConverter) : null;
            var mcConnShowBtn = mcConnObjId ? '<button type="button" class="trace-show-on-map-btn" data-object-id="' + escapeHtml(mcConnObjId) + '" style="margin-left: 8px; padding: 4px 8px; background: #3b82f6; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 0.7rem; font-weight: 600; white-space: nowrap;" title="Показать на карте">📍</button>' : '';
            html += '<div class="trace-step-row"><span class="trace-step-num trace-step-num-object">⇄</span><div class="trace-path-block trace-path-object"><span>⇄ Вывод на медиаконвертер: Волокно ' + item.fiberNumber + ' → ' + escapeHtml(item.mediaConverterName || 'Медиаконвертер') + '</span>' + mcConnShowBtn + '</div></div>';
            stepNumber++;
        } else if (item.type === 'radioBridgeConnection') {
            var rbConnObjId = item.radioBridge ? getObjectUniqueId(item.radioBridge) : null;
            var rbConnShowBtn = rbConnObjId ? '<button type="button" class="trace-show-on-map-btn" data-object-id="' + escapeHtml(rbConnObjId) + '" style="margin-left: 8px; padding: 4px 8px; background: #3b82f6; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 0.7rem; font-weight: 600; white-space: nowrap;" title="Показать на карте">📍</button>' : '';
            html += '<div class="trace-step-row"><span class="trace-step-num trace-step-num-object">◎</span><div class="trace-path-block trace-path-object"><span>◎ Вывод на радиомост: Волокно ' + item.fiberNumber + ' → ' + escapeHtml(item.radioBridgeName || 'Радиомост') + '</span>' + rbConnShowBtn + '</div></div>';
            stepNumber++;
        } else if (item.type === 'cable') {
            var cableObjId = item.cable ? getObjectUniqueId(item.cable) : null;
            var cableShowBtn = cableObjId ? '<button type="button" class="trace-show-on-map-btn" data-object-id="' + escapeHtml(cableObjId) + '" style="margin-left: 8px; padding: 4px 8px; background: #3b82f6; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 0.7rem; font-weight: 600; white-space: nowrap;" title="Показать на карте">📍</button>' : '';
            var cableType = item.cable ? item.cable.properties.get('cableType') : null;
            var traceCableObj = item.cable || null;
            var fiberColors = traceCableObj ? getFiberColors(traceCableObj) : (cableType ? getFiberColors(cableType) : []);
            var fiber = fiberColors.find(function(f) { return f.number === item.fiberNumber; });
            var fiberColor = fiber ? fiber.color : '#3b82f6';
            var fiberName = fiber ? fiber.name : '';
            var fiberTextColor = (fiberColor === '#FFFFFF' || fiberColor === '#FFFACD' || fiberColor === '#FFFF00') ? '#000' : '#fff';
            var waypointsHtml = (item.waypoints && window.FiberTrace && FiberTrace.renderWaypointsInlineHtml) ? FiberTrace.renderWaypointsInlineHtml(item.waypoints) : '';
            var segLenHtml = (item.segmentLengthM != null) ? '<span class="trace-item-len">~' + item.segmentLengthM + ' м</span>' : '';
            html += '<div class="trace-step-row"><span class="trace-step-num trace-step-num-cable">➡</span><div class="trace-path-block trace-path-cable" style="border-left-color: ' + fiberColor + ';"><div style="display: flex; align-items: center; flex-wrap: wrap; gap: 4px;"><span>📡 ' + escapeHtml(item.cableName) + '</span><span style="display: inline-flex; align-items: center; gap: 4px;"><span style="width: 16px; height: 16px; border-radius: 50%; background: ' + fiberColor + '; border: 1px solid #333; display: inline-block;"></span><span style="background: ' + fiberColor + '; color: ' + fiberTextColor + '; padding: 2px 8px; border-radius: 4px; font-weight: 600;">Волокно ' + item.fiberNumber + (fiberName ? ': ' + fiberName : '') + '</span></span>' + segLenHtml + waypointsHtml + '</div>' + cableShowBtn + '</div></div>';
            stepNumber++;
        } else if (item.type === 'connection') {
            var fromCableTrace = item.fromCable || (item.fromCableId ? objects.find(function(o) { return o.properties && o.properties.get('uniqueId') === item.fromCableId; }) : null);
            var toCableTrace = item.toCable || (item.toCableId ? objects.find(function(o) { return o.properties && o.properties.get('uniqueId') === item.toCableId; }) : null);
            var fromFiberColors = fromCableTrace ? getFiberColors(fromCableTrace) : (item.fromCableType ? getFiberColors(item.fromCableType) : []);
            var toFiberColors = toCableTrace ? getFiberColors(toCableTrace) : (item.toCableType ? getFiberColors(item.toCableType) : []);
            var fromFiber = fromFiberColors.find(function(f) { return f.number === item.fromFiberNumber; });
            var toFiber = toFiberColors.find(function(f) { return f.number === item.toFiberNumber; });
            var fromColor = fromFiber ? fromFiber.color : '#f59e0b';
            var toColor = toFiber ? toFiber.color : '#f59e0b';
            var fromTextColor = (fromColor === '#FFFFFF' || fromColor === '#FFFACD' || fromColor === '#FFFF00') ? '#000' : '#fff';
            var toTextColor = (toColor === '#FFFFFF' || toColor === '#FFFACD' || toColor === '#FFFF00') ? '#000' : '#fff';
            var fromFiberName = fromFiber ? fromFiber.name : '';
            var toFiberName = toFiber ? toFiber.name : '';
            var fromLabelText = item.fromLabel ? ' [' + escapeHtml(item.fromLabel) + ']' : '';
            var toLabelText = item.toLabel ? ' [' + escapeHtml(item.toLabel) + ']' : '';
            html += '<div class="trace-step-row"><span class="trace-step-num trace-step-num-connection">⚡</span><div class="trace-path-block trace-path-connection"><div style="display: flex; align-items: center; flex-wrap: wrap; gap: 6px;"><span>🔗 Соединение:</span><span style="display: inline-flex; align-items: center; gap: 4px;"><span style="width: 14px; height: 14px; border-radius: 50%; background: ' + fromColor + '; border: 1px solid #333;"></span><span style="background: ' + fromColor + '; color: ' + fromTextColor + '; padding: 2px 6px; border-radius: 4px; font-weight: 600; font-size: 0.8rem;">В' + item.fromFiberNumber + (fromFiberName ? ' (' + fromFiberName + ')' : '') + '</span></span>' + (fromLabelText ? '<span style="color: var(--accent-primary); font-weight: 500; font-size: 0.8rem;">' + fromLabelText + '</span>' : '') + '<span style="font-size: 1rem;">→</span><span style="display: inline-flex; align-items: center; gap: 4px;"><span style="width: 14px; height: 14px; border-radius: 50%; background: ' + toColor + '; border: 1px solid #333;"></span><span style="background: ' + toColor + '; color: ' + toTextColor + '; padding: 2px 6px; border-radius: 4px; font-weight: 600; font-size: 0.8rem;">В' + item.toFiberNumber + (toFiberName ? ' (' + toFiberName + ')' : '') + '</span></span>' + (toLabelText ? '<span style="color: var(--accent-primary); font-weight: 500; font-size: 0.8rem;">' + toLabelText + '</span>' : '') + '</div></div></div>';
            stepNumber++;
        } else if (item.type === 'nodeConnection') {
            var nodeConnObjId = item.node ? getObjectUniqueId(item.node) : null;
            var nodeConnShowBtn = nodeConnObjId ? '<button type="button" class="trace-show-on-map-btn" data-object-id="' + escapeHtml(nodeConnObjId) + '" style="margin-left: 8px; padding: 4px 8px; background: #3b82f6; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 0.7rem; font-weight: 600; white-space: nowrap;" title="Показать на карте">📍</button>' : '';
            html += '<div class="trace-step-row"><span class="trace-step-num trace-step-num-object">🔌</span><div class="trace-path-block trace-path-object"><span>🔌 Вывод на узел: Волокно ' + item.fiberNumber + ' → ' + escapeHtml(item.nodeName) + '</span>' + nodeConnShowBtn + '</div></div>';
            stepNumber++;
        } else if (item.type === 'splitterConnection') {
            var spObjId = item.splitter ? getObjectUniqueId(item.splitter) : null;
            var spShowBtn = spObjId ? '<button type="button" class="trace-show-on-map-btn" data-object-id="' + escapeHtml(spObjId) + '" style="margin-left: 8px; padding: 4px 8px; background: #3b82f6; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 0.7rem; font-weight: 600; white-space: nowrap;" title="Показать на карте">📍</button>' : '';
            var spName = item.splitter && item.splitter.properties ? (item.splitter.properties.get('name') || 'Сплиттер') : 'Сплиттер';
            html += '<div class="trace-step-row"><span class="trace-step-num trace-step-num-connection">🔀</span><div class="trace-path-block trace-path-connection"><div><span>→ Волокно идёт на сплиттер «' + escapeHtml(spName) + '»</span><span class="trace-path-muted">(волокно ' + item.fiberNumber + ')</span></div>' + spShowBtn + '</div></div>';
            stepNumber++;
        } else if (item.type === 'splitterOutputToOnu') {
            var spOutOnuId = item.onuObj ? getObjectUniqueId(item.onuObj) : null;
            var spOutOnuBtn = spOutOnuId ? '<button type="button" class="trace-show-on-map-btn" data-object-id="' + escapeHtml(spOutOnuId) + '" style="margin-left: 8px; padding: 4px 8px; background: #3b82f6; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 0.7rem; font-weight: 600; white-space: nowrap;" title="Показать на карте">📍</button>' : '';
            html += '<div class="trace-step-row"><span class="trace-step-num trace-step-num-onu">📡</span><div class="trace-path-block trace-path-object"><span>🔀 Выход сплиттера → ONU ' + escapeHtml(item.onuName || 'ONU') + '</span>' + spOutOnuBtn + '</div></div>';
            stepNumber++;
        } else if (item.type === 'splitterOutputToNode') {
            var spOutNodeId = item.nodeObj ? getObjectUniqueId(item.nodeObj) : null;
            var spOutNodeBtn = spOutNodeId ? '<button type="button" class="trace-show-on-map-btn" data-object-id="' + escapeHtml(spOutNodeId) + '" style="margin-left: 8px; padding: 4px 8px; background: #3b82f6; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 0.7rem; font-weight: 600; white-space: nowrap;" title="Показать на карте">📍</button>' : '';
            var spOutNodePort = item.switchPort != null ? ', SFP ' + item.switchPort : '';
            html += '<div class="trace-step-row"><span class="trace-step-num trace-step-num-object">🖥️</span><div class="trace-path-block trace-path-object"><span>🔀 Выход сплиттера → Узел ' + escapeHtml(item.nodeName || 'Узел') + escapeHtml(spOutNodePort) + '</span>' + spOutNodeBtn + '</div></div>';
            stepNumber++;
        } else if (item.type === 'splitterOutputToSplitter') {
            var toSpObjId = item.toSplitter ? getObjectUniqueId(item.toSplitter) : null;
            var toSpShowBtn = toSpObjId ? '<button type="button" class="trace-show-on-map-btn" data-object-id="' + escapeHtml(toSpObjId) + '" style="margin-left: 8px; padding: 4px 8px; background: #3b82f6; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 0.7rem; font-weight: 600; white-space: nowrap;" title="Показать на карте">📍</button>' : '';
            var toName = item.toSplitter && item.toSplitter.properties ? item.toSplitter.properties.get('name') || 'Сплиттер' : 'Сплиттер';
            html += '<div class="trace-step-row"><span class="trace-step-num trace-step-num-splitter">🔀</span><div class="trace-path-block trace-path-splitter"><span>🔀 Выход сплиттера → ' + escapeHtml(toName) + '</span>' + toSpShowBtn + '</div></div>';
            stepNumber++;
        } else if (item.type === 'splitterOutputToCrossPort') {
            var crossOutId = item.cross ? getObjectUniqueId(item.cross) : null;
            var crossOutBtn = crossOutId ? '<button type="button" class="trace-show-on-map-btn" data-object-id="' + escapeHtml(crossOutId) + '" style="margin-left: 8px; padding: 4px 8px; background: #3b82f6; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 0.7rem; font-weight: 600; white-space: nowrap;" title="Показать на карте">📍</button>' : '';
            html += '<div class="trace-step-row"><span class="trace-step-num trace-step-num-splitter">🔀</span><div class="trace-path-block trace-path-splitter"><span>🔀 Выход сплиттера → порт ' + item.crossPort + ' («' + escapeHtml(item.crossName || 'Кросс') + '»)</span>' + crossOutBtn + '</div></div>';
            stepNumber++;
        } else if (item.type === 'oltPortConnection') {
            var oltObjId = item.olt ? getObjectUniqueId(item.olt) : null;
            var oltShowBtn = oltObjId ? '<button type="button" class="trace-show-on-map-btn" data-object-id="' + escapeHtml(oltObjId) + '" style="margin-left: 8px; padding: 4px 8px; background: #3b82f6; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 0.7rem; font-weight: 600; white-space: nowrap;" title="Показать на карте">📍</button>' : '';
            var oltPortText = item.incoming ? 'приход' : formatOltPortDisplay(item.portNumber, item.portLabel || (item.olt ? getOltPortLabel(item.olt, item.portNumber) : ''));
            html += '<div class="trace-step-row"><span class="trace-step-num trace-step-num-olt">🔌</span><div class="trace-path-block trace-path-olt"><div><span>📶 Подключено к OLT «' + escapeHtml(item.oltName || 'OLT') + '», ' + escapeHtml(String(oltPortText)) + '</span><span class="trace-path-muted">(волокно ' + item.fiberNumber + ')</span></div>' + oltShowBtn + '</div></div>';
            stepNumber++;
        } else if (item.type === 'crossPortPatch') {
            var fromCrossId = item.fromCross ? getObjectUniqueId(item.fromCross) : null;
            var toCrossId = item.toCross ? getObjectUniqueId(item.toCross) : null;
            var patchPin = toCrossId ? '<button type="button" class="trace-show-on-map-btn" data-object-id="' + escapeHtml(toCrossId) + '" style="margin-left: 8px; padding: 4px 8px; background: #3b82f6; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 0.7rem; font-weight: 600; white-space: nowrap;" title="Показать на карте">📍</button>' : '';
            html += '<div class="trace-step-row"><span class="trace-step-num trace-step-num-connection">⇄</span><div class="trace-path-block trace-path-connection"><span>⇄ Кроссировка: «' + escapeHtml(item.fromCrossName || 'Кросс') + '» п.' + item.fromPort + ' → «' + escapeHtml(item.toCrossName || 'Кросс') + '» п.' + item.toPort + '</span>' + patchPin + '</div></div>';
            stepNumber++;
        }
    });
    var cablesCount = path.filter(function(p) { return p.type === 'cable'; }).length;
    var connectionsCount = path.filter(function(p) { return p.type === 'connection'; }).length;
    var oltCount = path.filter(function(p) { return p.type === 'object' && p.objectType === 'olt'; }).length;
    var splitterCount = path.filter(function(p) { return p.type === 'object' && p.objectType === 'splitter'; }).length;
    var onuCount = path.filter(function(p) { return p.type === 'object' && p.objectType === 'onu'; }).length;
    html += '<div style="margin-top: 8px; font-size: 0.8rem; color: var(--text-secondary);">📡 Кабелей: ' + cablesCount + ', 🔗 соединений: ' + connectionsCount + (oltCount + splitterCount + onuCount > 0 ? ', 📶 OLT: ' + oltCount + ', 🔀 Сплиттеров: ' + splitterCount + ', 📟 ONU: ' + onuCount : '') + '</div>';
    return { html: html, nextStepNumber: stepNumber };
}

function findSplitterOutputsForOnu(onuUid) {
    var hits = [];
    if (!onuUid) return hits;
    function scan(sp, hostObj) {
        if (!sp || !sp.properties) return;
        if (typeof syncSplitterInputFromHost === 'function') syncSplitterInputFromHost(sp);
        var outputs = sp.properties.get('outputConnections') || [];
        for (var oi = 0; oi < outputs.length; oi++) {
            var out = outputs[oi];
            if (out && traceUidEq(out.onuId, onuUid)) {
                hits.push({ splitter: sp, host: hostObj || sp._host || null, outputIndex: oi, out: out });
            }
        }
    }
    if (window.EmbeddedSplitters) {
        EmbeddedSplitters.forEach(function(sp) { scan(sp, sp._host); });
    }
    objects.forEach(function(o) {
        if (o.properties && o.properties.get('type') === 'splitter') scan(o, null);
    });
    return hits;
}

function findSplitterOnHostFiber(hostObj, cableId, fiberNumber, targetOnuId, _opts) {
    if (!hostObj || !cableId || fiberNumber == null) return null;
    _opts = _opts || {};

    function resolveSp(id) {
        return typeof resolveSplitterObject === 'function' ? resolveSplitterObject(id) : null;
    }

    var sc = typeof getHostAssignment === 'function'
        ? getHostAssignment(hostObj, 'splitterConnections', cableId, fiberNumber)
        : null;
    if (sc && sc.splitterId) {
        var spFromConn = resolveSp(sc.splitterId);
        if (spFromConn) return { splitter: spFromConn, host: hostObj };
    }

    var fiberGroup = [{ cableId: cableId, fiberNumber: Number(fiberNumber) }];
    var seenFib = {};
    seenFib[String(cableId) + ':' + Number(fiberNumber)] = true;
    function addFiber(cid, fn) {
        if (cid == null || fn == null || isNaN(Number(fn))) return;
        var k = String(cid) + ':' + Number(fn);
        if (seenFib[k]) return;
        seenFib[k] = true;
        fiberGroup.push({ cableId: cid, fiberNumber: Number(fn) });
    }
    if (typeof getSplicedFiberGroup === 'function') {
        (getSplicedFiberGroup(hostObj, cableId, fiberNumber) || []).forEach(function(g) {
            if (g) addFiber(g.cableId, g.fiberNumber);
        });
    }
    if (typeof getCrossPortMateFibers === 'function') {
        (getCrossPortMateFibers(hostObj, cableId, fiberNumber) || []).forEach(function(m) {
            if (m) addFiber(m.cableId, m.fiberNumber);
        });
    }
    function fiberInGroup(cid, fn) {
        if (cid == null || fn == null) return false;
        return !!seenFib[String(cid) + ':' + Number(fn)];
    }
    var hostPort = typeof getCrossPortForFiber === 'function'
        ? getCrossPortForFiber(hostObj, cableId, fiberNumber)
        : null;

    /* splitterConnections на любой жиле группы (сварка / mate) — и без targetOnuId */
    var scMap = hostObj.properties.get('splitterConnections') || {};
    for (var skey in scMap) {
        if (!Object.prototype.hasOwnProperty.call(scMap, skey)) continue;
        if (!scMap[skey] || !scMap[skey].splitterId) continue;
        var parsed = typeof parseFiberConnectionKey === 'function' ? parseFiberConnectionKey(skey) : null;
        if (!parsed || !fiberInGroup(parsed.cableId, parsed.fiberNumber)) continue;
        var spMap = resolveSp(scMap[skey].splitterId);
        if (!spMap) continue;
        if (typeof syncSplitterInputFromHost === 'function') syncSplitterInputFromHost(spMap);
        if (!targetOnuId) return { splitter: spMap, host: hostObj };
        var outsMap = spMap.properties.get('outputConnections') || [];
        for (var oj = 0; oj < outsMap.length; oj++) {
            if (outsMap[oj] && traceUidEq(outsMap[oj].onuId, targetOnuId)) {
                return { splitter: spMap, host: hostObj };
            }
        }
        return { splitter: spMap, host: hostObj };
    }

    if (window.EmbeddedSplitters && EmbeddedSplitters.isHost(hostObj)) {
        var list = EmbeddedSplitters.getList(hostObj) || [];
        var portMatched = null;
        var onuFallback = null;
        for (var ei = 0; ei < list.length; ei++) {
            var rec = list[ei];
            var facade = EmbeddedSplitters.createFacade(hostObj, rec);
            if (!facade) continue;
            if (typeof syncSplitterInputFromHost === 'function') syncSplitterInputFromHost(facade);
            var inF = facade.properties.get('inputFiber');
            if (!inF && rec.inputCableId && rec.inputFiberNumber != null) {
                inF = { cableId: rec.inputCableId, fiberNumber: rec.inputFiberNumber };
            }
            var inputMatches = !!(inF && fiberInGroup(inF.cableId, inF.fiberNumber));
            if (!inputMatches && hostPort != null && inF && typeof getCrossPortForFiber === 'function') {
                var inPort = getCrossPortForFiber(hostObj, inF.cableId, inF.fiberNumber);
                if (inPort != null && Number(inPort) === Number(hostPort)) inputMatches = true;
            }
            var outs = facade.properties.get('outputConnections') || [];
            var hasTargetOnu = false;
            var hasAnyOnu = false;
            for (var oi = 0; oi < outs.length; oi++) {
                if (!outs[oi]) continue;
                if (outs[oi].onuId) hasAnyOnu = true;
                if (targetOnuId && traceUidEq(outs[oi].onuId, targetOnuId)) hasTargetOnu = true;
            }
            if (inputMatches) {
                if (!targetOnuId || hasTargetOnu) return { splitter: facade, host: hostObj };
                return { splitter: facade, host: hostObj };
            }
            if (hostPort != null && inF && typeof getCrossPortForFiber === 'function') {
                var inPort2 = getCrossPortForFiber(hostObj, inF.cableId, inF.fiberNumber);
                if (inPort2 != null && Number(inPort2) === Number(hostPort) && hasAnyOnu) {
                    portMatched = { splitter: facade, host: hostObj };
                }
            }
            if (targetOnuId && hasTargetOnu) {
                onuFallback = { splitter: facade, host: hostObj };
            } else if (!targetOnuId && hasAnyOnu && !onuFallback) {
                onuFallback = { splitter: facade, host: hostObj };
            }
        }
        if (portMatched) return portMatched;
        if (onuFallback && (targetOnuId || list.length === 1)) return onuFallback;

        /*
         * GPON: сплиттер на кроссе без входной жилы (ещё не свели в схеме).
         * При трассировке к ONU считаем пришедшую жилу входом — иначе ствол
         * обрывается на кроссе, хотя сплиттер на панели уже есть.
         */
        if (!_opts.skipUnbound) {
            var unbound = [];
            for (var ui = 0; ui < list.length; ui++) {
                var urec = list[ui];
                var ufac = EmbeddedSplitters.createFacade(hostObj, urec);
                if (!ufac) continue;
                if (typeof syncSplitterInputFromHost === 'function') syncSplitterInputFromHost(ufac);
                var uIn = ufac.properties.get('inputFiber');
                if (!uIn && urec.inputCableId && urec.inputFiberNumber != null) {
                    uIn = { cableId: urec.inputCableId, fiberNumber: urec.inputFiberNumber };
                }
                if (uIn && uIn.cableId != null && uIn.fiberNumber != null) continue;
                unbound.push(ufac);
            }
            if (unbound.length === 1) {
                return { splitter: unbound[0], host: hostObj, inferredInput: true };
            }
            if (unbound.length > 1 && !targetOnuId) {
                return { splitter: unbound[0], host: hostObj, inferredInput: true };
            }
        }
    }

    /* Отдельный объект-сплиттер на карте с inputFiber из группы (сварка/mate) */
    if (Array.isArray(objects)) {
        for (var si = 0; si < objects.length; si++) {
            var sobj = objects[si];
            if (!sobj || !sobj.properties || sobj.properties.get('type') !== 'splitter') continue;
            if (window.EmbeddedSplitters && typeof EmbeddedSplitters.isFacade === 'function' &&
                EmbeddedSplitters.isFacade(sobj)) continue;
            if (typeof syncSplitterInputFromHost === 'function') syncSplitterInputFromHost(sobj);
            var sin = sobj.properties.get('inputFiber') ||
                (typeof getSplitterRootInputFiber === 'function' ? getSplitterRootInputFiber(sobj) : null);
            if (!sin || !fiberInGroup(sin.cableId, sin.fiberNumber)) continue;
            if (!targetOnuId) return { splitter: sobj, host: hostObj };
            var sOuts = sobj.properties.get('outputConnections') || [];
            for (var so = 0; so < sOuts.length; so++) {
                if (sOuts[so] && traceUidEq(sOuts[so].onuId, targetOnuId)) {
                    return { splitter: sobj, host: hostObj };
                }
            }
            return { splitter: sobj, host: hostObj };
        }
    }

    /* Соседи в шкафу — сплиттер может висеть на другом member */
    if (!_opts.skipCabinet && typeof collectDropAssignmentHosts === 'function') {
        var cabHosts = collectDropAssignmentHosts(hostObj) || [];
        for (var hi = 0; hi < cabHosts.length; hi++) {
            var ch = cabHosts[hi];
            if (!ch || ch === hostObj) continue;
            if (getObjectUniqueId(ch) === getObjectUniqueId(hostObj)) continue;
            var cabHit = findSplitterOnHostFiber(ch, cableId, fiberNumber, targetOnuId, { skipCabinet: true });
            if (cabHit) return cabHit;
        }
    }
    return null;
}

function hostHasCableFiber(hostObj, cableId, fiberNumber) {
    if (!hostObj || !cableId || fiberNumber == null) return false;
    if (typeof crossHasFiberForConnection === 'function') {
        return crossHasFiberForConnection(hostObj, cableId, fiberNumber);
    }
    if (typeof getConnectedCables === 'function') {
        return getConnectedCables(hostObj).some(function(c) {
            return c.properties && c.properties.get('uniqueId') === cableId;
        });
    }
    return false;
}

function findTargetOnuFiberAtHost(hostObj, cableId, targetOnuId) {
    if (!hostObj || !targetOnuId) return null;
    var onuObj = typeof getMapObjectByUid === 'function' ? getMapObjectByUid(targetOnuId, 'onu') : null;
    if (!onuObj) {
        onuObj = objects.find(function(o) {
            return o.properties && o.properties.get('type') === 'onu' && traceUidEq(getObjectUniqueId(o), targetOnuId);
        });
    }
    if (!onuObj) return null;
    var inc = onuObj.properties.get('incomingFiber');
    if (!inc || !inc.cableId || inc.fiberNumber == null) return null;
    if (cableId && inc.cableId !== cableId) return null;
    if (!hostHasCableFiber(hostObj, inc.cableId, inc.fiberNumber)) return null;
    return { cableId: inc.cableId, fiberNumber: inc.fiberNumber, onu: onuObj };
}

function tryAppendOnuAtHostForTrace(path, hostObj, cableId, fiberNumber, targetOnuId) {
    if (!path || !hostObj || !targetOnuId || cableId == null || fiberNumber == null) return false;
    var hostType = hostObj.properties.get('type');

    var onuConn = typeof getHostAssignment === 'function'
        ? getHostAssignment(hostObj, 'onuConnections', cableId, fiberNumber)
        : null;
    if (onuConn && traceUidEq(onuConn.onuId, targetOnuId)) {
        var onuDirect = objects.find(function(o) {
            return o.properties && o.properties.get('type') === 'onu' && traceUidEq(getObjectUniqueId(o), targetOnuId);
        });
        if (onuDirect) {
            path.push({
                type: 'onuConnection',
                cableId: cableId,
                fiberNumber: fiberNumber,
                onuName: onuConn.onuName || onuDirect.properties.get('name') || 'ONU',
                cross: hostObj,
                onu: onuDirect,
                routeIds: onuConn.routeIds || [],
                distanceM: (typeof measureHostToOnuDropDistanceM === 'function'
                    ? measureHostToOnuDropDistanceM(hostObj, onuDirect, onuConn.routeIds || [])
                    : 0)
            });
            path.push({
                type: 'object',
                objectType: 'onu',
                objectName: onuDirect.properties.get('name') || 'ONU',
                object: onuDirect
            });
            return true;
        }
    }

    if (typeof findSplitterOnHostFiber === 'function' && typeof appendSplitterOnuStepsToPath === 'function') {
        var spHit = findSplitterOnHostFiber(hostObj, cableId, fiberNumber, targetOnuId);
        if (spHit && spHit.splitter) {
            var extended = appendSplitterOnuStepsToPath(path.slice(), spHit.splitter, targetOnuId, hostObj);
            if (pathReachesOnu(extended, targetOnuId)) {
                extended.slice(path.length).forEach(function(step) { path.push(step); });
                return true;
            }
        }
    }

    if (isFiberHostType(hostType)) {
        var target = findTargetOnuFiberAtHost(hostObj, cableId, targetOnuId);
        if (target && target.onu) {
            if (Number(target.fiberNumber) !== Number(fiberNumber)) {
                var fiberLabels = hostObj.properties.get('fiberLabels') || {};
                path.push({
                    type: 'connection',
                    fromCableId: cableId,
                    fromFiberNumber: fiberNumber,
                    fromLabel: fiberLabels[cableId + '-' + fiberNumber] || '',
                    fromCableType: null,
                    toCableId: cableId,
                    toFiberNumber: target.fiberNumber,
                    toLabel: fiberLabels[cableId + '-' + target.fiberNumber] || '',
                    toCableType: null,
                    sleeve: hostObj,
                    internalCrossFiber: true
                });
            }
            path.push({
                type: 'onuConnection',
                cableId: target.cableId,
                fiberNumber: target.fiberNumber,
                onuName: target.onu.properties.get('name') || 'ONU',
                cross: hostObj,
                onu: target.onu
            });
            path.push({
                type: 'object',
                objectType: 'onu',
                objectName: target.onu.properties.get('name') || 'ONU',
                object: target.onu
            });
            return true;
        }
    }
    return false;
}

function appendSplitterOnuStepsToPath(path, splitterObj, onuUid, hostObj) {
    if (!path || !splitterObj || !onuUid) return path;
    if (pathReachesOnu(path, onuUid)) return path;
    var onuObj = typeof getMapObjectByUid === 'function' ? getMapObjectByUid(onuUid, 'onu') : null;
    if (!onuObj) {
        onuObj = objects.find(function(o) {
            return o.properties && o.properties.get('type') === 'onu' && getObjectUniqueId(o) === onuUid;
        });
    }
    if (!onuObj) return path;
    var out = path.slice();
    var spUid = getObjectUniqueId(splitterObj);
    var hasSp = out.some(function(it) {
        if (it.type === 'object' && it.objectType === 'splitter' && it.object && getObjectUniqueId(it.object) === spUid) return true;
        if (it.type === 'splitterConnection' && it.splitter && getObjectUniqueId(it.splitter) === spUid) return true;
        return false;
    });
    if (!hasSp) {
        out.push({
            type: 'splitterConnection',
            sleeve: hostObj || splitterObj._host || null,
            splitter: splitterObj,
            cableId: null,
            fiberNumber: null
        });
        out.push({
            type: 'object',
            objectType: 'splitter',
            objectName: splitterObj.properties.get('name') || 'Сплиттер',
            object: splitterObj,
            port: null
        });
    }
    var onuSteps = typeof buildSplitterOutputToOnuPathSteps === 'function'
        ? buildSplitterOutputToOnuPathSteps(splitterObj, onuObj, null)
        : null;
    if (onuSteps && onuSteps.length) {
        onuSteps.forEach(function(step) { out.push(step); });
    } else {
        out.push({
            type: 'splitterOutputToOnu',
            splitter: splitterObj,
            onuObj: onuObj,
            onuName: onuObj.properties.get('name') || 'ONU'
        });
        out.push({
            type: 'object',
            objectType: 'onu',
            objectName: onuObj.properties.get('name') || 'ONU',
            object: onuObj,
            port: null
        });
    }
    return out;
}

function isOnuOnOltFeederBranch(oltObj, hostObj, cableId, fiberNumber) {
    if (!oltObj || !hostObj || !cableId) return false;
    var oltUid = getObjectUniqueId(oltObj);
    var incoming = typeof getDisplayOltIncomingFiber === 'function'
        ? getDisplayOltIncomingFiber(oltObj)
        : (oltObj.properties.get('incomingFiber') || null);
    if (incoming && incoming.cableId === cableId) {
        if (Number(incoming.fiberNumber) === Number(fiberNumber)) return true;
        var oltMap = hostObj.properties.get('oltConnections') || {};
        for (var key in oltMap) {
            if (!oltMap[key] || !traceUidEq(oltMap[key].oltId, oltUid)) continue;
            var parsed = typeof parseFiberConnectionKey === 'function' ? parseFiberConnectionKey(key) : null;
            if (parsed && parsed.cableId === cableId) return true;
        }
        var oltCabId = typeof getObjectCabinetId === 'function' ? getObjectCabinetId(oltObj) : '';
        var hostCabId = typeof getObjectCabinetId === 'function' ? getObjectCabinetId(hostObj) : '';
        if (oltCabId && hostCabId && oltCabId === hostCabId) return true;
    }
    return typeof isFiberReachableToOlt === 'function' &&
        isFiberReachableToOlt(hostObj, cableId, fiberNumber);
}

function oltPortAssignsOnu(oltObj, portNumber, onuUid) {
    if (!oltObj || !onuUid || portNumber == null) return false;
    var ass = (oltObj.properties.get('portAssignments') || {})[String(portNumber)];
    return !!(ass && traceUidEq(ass.onuId, onuUid));
}

function tryCompleteOltTraceToOnu(oltObj, portNumber, startObj, cableId, fiberNumber, onuUid, partialPaths, traceOptions) {
    if (!onuUid || !oltObj) return null;
    var opts = Object.assign({}, traceOptions || {}, { traceTowardOnu: true, targetOnuId: onuUid });
    var biasPrev = findOltTraceBiasPrevious(startObj, cableId, fiberNumber, oltObj);
    if (biasPrev) opts.initialPreviousObject = biasPrev;

    var directAtHost = [];
    if (tryAppendOnuAtHostForTrace(directAtHost, startObj, cableId, fiberNumber, onuUid)) {
        var feederForDirect = traceFiberPathFromObject(startObj, cableId, fiberNumber, opts);
        var mergedDirect = (!feederForDirect.error && feederForDirect.path.length)
            ? feederForDirect.path.slice()
            : [{
                type: 'start',
                objectType: startObj.properties.get('type'),
                objectName: startObj.properties.get('name') || getObjectTypeName(startObj.properties.get('type')),
                object: startObj,
                port: (startObj.properties.get('type') === 'cross')
                    ? ((startObj.properties.get('fiberPorts') || {})[cableId + '-' + fiberNumber] || null)
                    : null
            }];
        directAtHost.forEach(function(step) { mergedDirect.push(step); });
        if (pathReachesOnu(mergedDirect, onuUid)) {
            return prependOltPrefixToPath(mergedDirect, oltObj, portNumber, startObj, cableId, fiberNumber);
        }
    }

    var hits = findSplitterOutputsForOnu(onuUid);
    if (!hits.length) return null;
    var trustedOnu = oltPortAssignsOnu(oltObj, portNumber, onuUid);

    for (var hi = 0; hi < hits.length; hi++) {
        var hit = hits[hi];
        var sp = hit.splitter;
        if (typeof syncSplitterInputFromHost === 'function') syncSplitterInputFromHost(sp);
        var hostIn = typeof getSplitterHostInputFiber === 'function' ? getSplitterHostInputFiber(sp) : null;
        if (!hostIn || !hostIn.hostObj || !hostIn.cableId || hostIn.fiberNumber == null) continue;
        if (!trustedOnu && !isOnuOnOltFeederBranch(oltObj, hostIn.hostObj, hostIn.cableId, hostIn.fiberNumber)) continue;

        var spRes = traceAllFiberPathsFromObject(hostIn.hostObj, hostIn.cableId, hostIn.fiberNumber, opts);
        var spPaths = spRes.paths || [];
        for (var pi = 0; pi < spPaths.length; pi++) {
            if (pathReachesOnu(spPaths[pi], onuUid)) {
                return prependOltPrefixToPath(spPaths[pi], oltObj, portNumber, startObj, cableId, fiberNumber);
            }
        }

        var base = null;
        if (partialPaths && partialPaths.length) {
            for (var bi = 0; bi < partialPaths.length; bi++) {
                if (partialPaths[bi] && partialPaths[bi].length) { base = partialPaths[bi]; break; }
            }
        }
        if (!base) {
            var feederRes = traceFiberPathFromObject(startObj, cableId, fiberNumber, opts);
            if (!feederRes.error && feederRes.path.length) base = feederRes.path;
        }
        if (base) {
            var extended = appendSplitterOnuStepsToPath(base, sp, onuUid, hostIn.hostObj);
            if (pathReachesOnu(extended, onuUid)) {
                return prependOltPrefixToPath(extended, oltObj, portNumber, startObj, cableId, fiberNumber);
            }
        }

        var minimal = [{
            type: 'start',
            objectType: hostIn.hostObj.properties.get('type'),
            objectName: hostIn.hostObj.properties.get('name') || getObjectTypeName(hostIn.hostObj.properties.get('type')),
            object: hostIn.hostObj,
            port: (hostIn.hostObj.properties.get('type') === 'cross')
                ? ((hostIn.hostObj.properties.get('fiberPorts') || {})[hostIn.cableId + '-' + hostIn.fiberNumber] || null)
                : null
        }];
        minimal = appendSplitterOnuStepsToPath(minimal, sp, onuUid, hostIn.hostObj);
        if (pathReachesOnu(minimal, onuUid)) {
            var feederOnly = traceFiberPathFromObject(startObj, cableId, fiberNumber, opts);
            if (!feederOnly.error && feederOnly.path.length > 1) {
                var merged = feederOnly.path.slice();
                var hostUid = getObjectUniqueId(hostIn.hostObj);
                var hostIdx = -1;
                for (var mi = merged.length - 1; mi >= 0; mi--) {
                    var mit = merged[mi];
                    if (mit.type === 'object' && mit.object && getObjectUniqueId(mit.object) === hostUid) {
                        hostIdx = mi;
                        break;
                    }
                }
                if (hostIdx >= 0) {
                    merged = merged.slice(0, hostIdx + 1).concat(minimal.slice(1));
                    if (pathReachesOnu(merged, onuUid)) {
                        return prependOltPrefixToPath(merged, oltObj, portNumber, startObj, cableId, fiberNumber);
                    }
                }
            }
            return prependOltPrefixToPath(minimal, oltObj, portNumber, startObj, cableId, fiberNumber);
        }
    }
    return null;
}

function findOltTraceStartHost(oltObj, cableId, fiberNumber, extraAssignmentProps) {
    if (!cableId || fiberNumber == null || !Array.isArray(objects)) return null;
    var oltCabId = (typeof getObjectCabinetId === 'function' && oltObj) ? getObjectCabinetId(oltObj) : '';
    var extraProps = Array.isArray(extraAssignmentProps) ? extraAssignmentProps : [];
    var candidates = [];
    for (var hi = 0; hi < objects.length; hi++) {
        var slot = objects[hi];
        if (!slot || !slot.properties || !isFiberHostType(slot.properties.get('type'))) continue;
        var matched = getHostAssignment(slot, 'oltConnections', cableId, fiberNumber) ||
            getHostAssignment(slot, 'onuConnections', cableId, fiberNumber) ||
            getHostAssignment(slot, 'splitterConnections', cableId, fiberNumber);
        if (!matched) {
            for (var ep = 0; ep < extraProps.length; ep++) {
                if (getHostAssignment(slot, extraProps[ep], cableId, fiberNumber)) {
                    matched = true;
                    break;
                }
            }
        }
        if (matched) candidates.push(slot);
    }
    if (!candidates.length && oltCabId && typeof getCabinetByUid === 'function') {
        var oltCab = getCabinetByUid(oltCabId);
        var oltCable = objects.find(function(c) {
            return c.properties && c.properties.get('type') === 'cable' && c.properties.get('uniqueId') === cableId;
        });
        if (oltCab && oltCable && typeof findCabinetMemberOnCable === 'function') {
            var cabHost = findCabinetMemberOnCable(oltCab, oltCable, { fiberKey: cableId + '-' + fiberNumber });
            if (cabHost && cabHost.properties && isFiberHostType(cabHost.properties.get('type'))) {
                return cabHost;
            }
        }
        var oltUid = oltObj ? getObjectUniqueId(oltObj) : null;
        if (oltUid) {
            getCabinetMembers(oltCabId).forEach(function(member) {
                if (!member || !member.properties || !isFiberHostType(member.properties.get('type'))) return;
                var oltMap = member.properties.get('oltConnections') || {};
                Object.keys(oltMap).forEach(function(key) {
                    var conn = oltMap[key];
                    if (!conn || !traceUidEq(conn.oltId, oltUid)) return;
                    var parsed = typeof parseFiberConnectionKey === 'function' ? parseFiberConnectionKey(key) : null;
                    if (parsed && parsed.cableId === cableId && parsed.fiberNumber === fiberNumber) {
                        candidates.push(member);
                    }
                });
            });
        }
    }
    if (!candidates.length) return null;
    if (oltCabId) {
        for (var ci = 0; ci < candidates.length; ci++) {
            if (getObjectCabinetId(candidates[ci]) === oltCabId) return candidates[ci];
        }
    }
    return candidates[0];
}

function resolveOltTraceStartObject(oltObj, cableId, fiberNumber, extraAssignmentProps) {
    var host = findOltTraceStartHost(oltObj, cableId, fiberNumber, extraAssignmentProps);
    if (host) return host;
    var oltCabId = (typeof getObjectCabinetId === 'function' && oltObj) ? getObjectCabinetId(oltObj) : '';
    if (!oltCabId) return oltObj || null;
    if (cableId == null || fiberNumber == null) return null;
    if (typeof getCabinetByUid === 'function') {
        var oltCab = getCabinetByUid(oltCabId);
        var oltCable = objects.find(function(c) {
            return c.properties && c.properties.get('type') === 'cable' && c.properties.get('uniqueId') === cableId;
        });
        if (oltCab && oltCable && typeof findCabinetMemberOnCable === 'function') {
            var cabHost = findCabinetMemberOnCable(oltCab, oltCable, { fiberKey: cableId + '-' + fiberNumber });
            if (cabHost) return cabHost;
        }
    }
    if (typeof getCabinetMembers === 'function') {
        var members = getCabinetMembers(oltCabId);
        for (var mi = 0; mi < members.length; mi++) {
            var member = members[mi];
            if (!member || !member.properties || !isFiberHostType(member.properties.get('type'))) continue;
            if (getHostAssignment(member, 'oltConnections', cableId, fiberNumber)) return member;
        }
    }
    return null;
}

function findOltCableEndpointForBias(cable, oltObj) {
    if (!cable || !oltObj) return null;
    var matchPt = typeof traceRouteObjectsMatch === 'function' ? traceRouteObjectsMatch : function(a, b) {
        return a === b || (a && b && getObjectUniqueId(a) === getObjectUniqueId(b));
    };
    var fromObj = cable.properties.get('from');
    var toObj = cable.properties.get('to');
    if (matchPt(fromObj, oltObj)) return fromObj;
    if (matchPt(toObj, oltObj)) return toObj;
    var oltCabId = typeof getObjectCabinetId === 'function' ? getObjectCabinetId(oltObj) : '';
    if (!oltCabId) return null;
    if (fromObj && fromObj.properties && fromObj.properties.get('type') === 'cabinet' &&
        getObjectUniqueId(fromObj) === oltCabId) return fromObj;
    if (toObj && toObj.properties && toObj.properties.get('type') === 'cabinet' &&
        getObjectUniqueId(toObj) === oltCabId) return toObj;
    return null;
}

function findOltTraceBiasPrevious(startHost, cableId, fiberNumber, oltObj) {
    if (!startHost || !cableId) return null;
    var cable = objects.find(function(c) {
        return c.properties && c.properties.get('type') === 'cable' && c.properties.get('uniqueId') === cableId;
    });
    if (!cable) return null;
    if (oltObj) {
        var oltEndpoint = findOltCableEndpointForBias(cable, oltObj);
        if (oltEndpoint) return oltEndpoint;
    }
    if (typeof getCableRoutePosition !== 'function') return null;
    var routePos = getCableRoutePosition(cable, startHost);
    if (!routePos) return null;
    function isFeederType(obj) {
        if (!obj || !obj.properties) return false;
        var t = obj.properties.get('type');
        return isSleeveLikeHostType(t) || t === 'support' || t === 'attachment' || t === 'manhole';
    }
    if (routePos.forward && routePos.backward) {
        if (isFeederType(routePos.forward)) return routePos.forward;
        if (isFeederType(routePos.backward)) return routePos.backward;
        return routePos.forward;
    }
    if (routePos.forward) return routePos.forward;
    return null;
}

function pathReachesOnu(path, onuUid) {
    if (!path || !onuUid) return false;
    for (var i = 0; i < path.length; i++) {
        var item = path[i];
        if (item.type === 'object' && item.objectType === 'onu' && item.object &&
            traceUidEq(getObjectUniqueId(item.object), onuUid)) return true;
        if (item.type === 'onuConnection' && item.onu && traceUidEq(getObjectUniqueId(item.onu), onuUid)) return true;
        if (item.type === 'splitterOutputToOnu' && item.onuObj && traceUidEq(getObjectUniqueId(item.onuObj), onuUid)) return true;
    }
    return false;
}

function filterPathsToTargetOnu(paths, onuUid) {
    if (!onuUid || !paths || !paths.length) return paths || [];
    var matched = paths.filter(function(p) { return pathReachesOnu(p, onuUid); });
    return matched.length ? matched : paths;
}

function preferOnuTracePaths(paths, onuUid) {
    if (!onuUid || !paths || paths.length <= 1) return paths;
    return paths.slice().sort(function(a, b) {
        var aHit = pathReachesOnu(a, onuUid) ? 1 : 0;
        var bHit = pathReachesOnu(b, onuUid) ? 1 : 0;
        if (bHit !== aHit) return bHit - aHit;
        return (b ? b.length : 0) - (a ? a.length : 0);
    });
}

function buildOltTracePrefixSteps(oltObj, portNumber, startObj, cableId, fiberNumber) {
    if (!oltObj || !startObj || fiberNumber == null) return [];
    var oltUid = getObjectUniqueId(oltObj);
    var startUid = getObjectUniqueId(startObj);
    if (oltUid && startUid && oltUid === startUid) return [];

    var oltName = oltObj.properties.get('name') || 'OLT';
    var portLabel = typeof getOltPortLabel === 'function' ? getOltPortLabel(oltObj, portNumber) : '';
    // «Приход» только для uplink, не для PON-порта (даже если жила совпала с incomingFiber).
    var incoming = false;
    var assForPort = (oltObj.properties.get('portAssignments') || {})[String(portNumber)];
    var isPonPort = !!(assForPort && (assForPort.cableId != null || assForPort.onuId || assForPort.mediaConverterId ||
        (assForPort.crossId != null && assForPort.crossPort != null)));
    if (!isPonPort) {
        var inc = typeof getDisplayOltIncomingFiber === 'function'
            ? getDisplayOltIncomingFiber(oltObj)
            : oltObj.properties.get('incomingFiber');
        if (inc && cableId && inc.cableId === cableId && Number(inc.fiberNumber) === Number(fiberNumber)) {
            incoming = true;
        }
    }

    var steps = [{
        type: 'start',
        objectType: 'olt',
        objectName: oltName,
        object: oltObj,
        port: portNumber != null ? portNumber : null
    }, {
        type: 'oltPortConnection',
        cableId: cableId || null,
        fiberNumber: fiberNumber,
        oltName: oltName,
        portNumber: portNumber,
        portLabel: portLabel,
        incoming: incoming,
        olt: oltObj
    }];

    var cable = cableId ? objects.find(function(c) {
        return c.properties && c.properties.get('type') === 'cable' && c.properties.get('uniqueId') === cableId;
    }) : null;
    if (!cable) {
        // Без реального кабеля не подсовываем кросс/муфту в префикс — иначе «фантомный» хост.
        return steps;
    }

    var matchPt = typeof traceRouteObjectsMatch === 'function' ? traceRouteObjectsMatch : function(a, b) {
        return a === b || (a && b && getObjectUniqueId(a) === getObjectUniqueId(b));
    };
    var fromObj = cable.properties.get('from');
    var toObj = cable.properties.get('to');
    var oltOnCable = matchPt(fromObj, oltObj) || matchPt(toObj, oltObj);
    var hostOnCable = matchPt(fromObj, startObj) || matchPt(toObj, startObj);
    var hostOnRoute = hostOnCable;
    if (!hostOnRoute && typeof getCableRoutePointsForTrace === 'function') {
        var routePts = getCableRoutePointsForTrace(cable) || [];
        for (var ri = 0; ri < routePts.length; ri++) {
            if (matchPt(routePts[ri], startObj)) {
                hostOnRoute = true;
                break;
            }
        }
    }

    if (oltOnCable && hostOnCable) {
        steps.push({
            type: 'cable',
            cableId: cableId,
            cableName: cable.properties.get('cableName') || getCableDescription(cable.properties.get('cableType')),
            fiberNumber: fiberNumber,
            cable: cable
        });
    }

    // Хост в префиксе — только если он реально на этом кабеле (конец или трасса).
    if (hostOnRoute && startObj.properties && isFiberHostType(startObj.properties.get('type'))) {
        var hostType = startObj.properties.get('type');
        steps.push({
            type: 'object',
            objectType: hostType,
            objectName: startObj.properties.get('name') || getObjectTypeName(hostType),
            object: startObj,
            port: (hostType === 'cross') ? ((startObj.properties.get('fiberPorts') || {})[cableId + '-' + fiberNumber] || null) : null
        });
    }
    return steps;
}

function prependOltPrefixToPath(path, oltObj, portNumber, startObj, cableId, fiberNumber) {
    if (!path || !path.length || !oltObj) return path;
    var prefix = buildOltTracePrefixSteps(oltObj, portNumber, startObj, cableId, fiberNumber);
    if (!prefix.length) return path;

    var rest = path.slice();
    if (rest[0] && rest[0].type === 'start') rest = rest.slice(1);

    var lastPrefix = prefix[prefix.length - 1];
    if (lastPrefix && lastPrefix.type === 'object' && rest[0] && rest[0].type === 'object' &&
        getObjectUniqueId(lastPrefix.object) === getObjectUniqueId(rest[0].object)) {
        rest = rest.slice(1);
    }
    if (prefix.length >= 2 && prefix[prefix.length - 2].type === 'cable' &&
        rest[0] && rest[0].type === 'cable' && prefix[prefix.length - 2].cableId === rest[0].cableId) {
        rest = rest.slice(1);
    }
    var oltUid = getObjectUniqueId(oltObj);
    while (rest.length) {
        var head = rest[0];
        if (head.type === 'object' && head.objectType === 'olt' && head.object &&
            getObjectUniqueId(head.object) === oltUid) {
            rest = rest.slice(1);
            continue;
        }
        if (head.type === 'oltPortConnection' && head.olt && getObjectUniqueId(head.olt) === oltUid) {
            rest = rest.slice(1);
            continue;
        }
        break;
    }
    return prefix.concat(rest);
}

function showFiberTraceFromOLTPort(oltObj, oltName, portNumber, startObj, cableId, fiberNumber, traceOptions, targetOnu) {
    var portLabelEarly = getOltPortLabel(oltObj, portNumber);
    var loadingSubtitle = formatOltPortDisplay(portNumber, portLabelEarly, true) + ' · ' + (oltName || 'OLT');
    runFiberTraceWithLoading({
        title: 'Трассировка от OLT',
        subtitle: loadingSubtitle
    }, function(ctl) {
        return (async function() {
        if (ctl && ctl.setProgress) ctl.setProgress('Строим маршрут…', 'Обходим кабели и сварки', 18);
        if (ctl && ctl.yield) await ctl.yield(16);
        if (ctl && ctl.isCancelled && ctl.isCancelled()) return;
        var opts = traceOptions ? Object.assign({}, traceOptions) : {};
        /* expandAllSplitterBranches — полная GPON-схема: не сужаем до одного ONU */
        var expandAll = !!opts.expandAllSplitterBranches;
        if (targetOnu && targetOnu.properties && !expandAll) {
            opts.targetOnuId = getObjectUniqueId(targetOnu);
            opts.traceTowardOnu = true;
        } else if (expandAll) {
            opts.traceTowardOnu = true;
            delete opts.targetOnuId;
        }
        var biasPrev = findOltTraceBiasPrevious(startObj, cableId, fiberNumber, oltObj);
        if (biasPrev) {
            opts = Object.assign({}, opts, { initialPreviousObject: biasPrev });
        }
        const res = traceAllFiberPathsFromObject(startObj, cableId, fiberNumber, opts);
        if (res.error) {
            failFiberTraceLoading('Ошибка трассировки: ' + res.error, false);
            return;
        }
        if (ctl && ctl.setProgress) ctl.setProgress('Собираем ветки…', 'Готовим шаги маршрута', 45);
        if (ctl && ctl.yield) await ctl.yield(16);
        if (ctl && ctl.isCancelled && ctl.isCancelled()) return;
        var displayPaths = res.paths.length
            ? res.paths.map(function(p) {
                return prependOltPrefixToPath(p, oltObj, portNumber, startObj, cableId, fiberNumber);
            })
            : [];
        if (opts.targetOnuId && !expandAll) {
            displayPaths = filterPathsToTargetOnu(displayPaths, opts.targetOnuId);
            displayPaths = preferOnuTracePaths(displayPaths, opts.targetOnuId);
            if (!displayPaths.some(function(p) { return pathReachesOnu(p, opts.targetOnuId); })) {
                var fallbackPath = tryCompleteOltTraceToOnu(
                    oltObj, portNumber, startObj, cableId, fiberNumber, opts.targetOnuId, displayPaths, opts
                );
                if (fallbackPath) {
                    displayPaths = [fallbackPath];
                } else if (displayPaths.length) {
                    if (typeof showWarning === 'function') {
                        showWarning('Путь до ONU не найден — показан ближайший участок сети', 'Трассировка');
                    }
                }
            }
        }
        // Срезать только фантомную панель; ствол кросс→кабель→сплиттер сохраняем.
        displayPaths = displayPaths.map(function(p) {
            return peelSpuriousOltAttachHostsFromPath(p, expandAll ? null : (opts.targetOnuId || null));
        }).filter(function(p) { return p && p.length; });
        if (!displayPaths.length) {
            failFiberTraceLoading('Путь не найден', true);
            return;
        }
        /* Отбросить схлопнутые OLT→ONU, если есть ствол с кроссом/сплиттером */
        if (typeof pathLooksLikeCollapsedOltOnu === 'function') {
            var richPaths = displayPaths.filter(function(p) {
                return !pathLooksLikeCollapsedOltOnu(p);
            });
            if (richPaths.length) displayPaths = richPaths;
        }
        var portLabel = getOltPortLabel(oltObj, portNumber);
        var bodyHtml = '<p class="trace-intro">OLT «' + escapeHtml(oltName) + '», ' + escapeHtml(formatOltPortDisplay(portNumber, portLabel)) + '</p>';
        if (displayPaths.length > 1 && window.FiberTrace && FiberTrace.renderPathsOverviewHtml) {
            bodyHtml += FiberTrace.renderPathsOverviewHtml(displayPaths);
        }
        var stepNum = 1;
        for (var pi = 0; pi < displayPaths.length; pi++) {
            if (ctl && ctl.isCancelled && ctl.isCancelled()) return;
            if (displayPaths.length > 1 && pi > 0) {
                bodyHtml += '<div class="trace-branch-separator" data-branch-index="' + pi + '">' + escapeHtml(FiberTrace.getPathEndpointLabel(displayPaths[pi])) + '</div>';
            }
            var pathHtml = renderOnePathToTraceHtml(displayPaths[pi], stepNum);
            bodyHtml += '<div class="trace-branch-block" data-branch-index="' + pi + '">' + pathHtml.html + '</div>';
            stepNum = pathHtml.nextStepNumber;
            if (ctl && ctl.setProgress && (pi % 2 === 0 || pi === displayPaths.length - 1)) {
                var pctHtml = 45 + Math.round(((pi + 1) / Math.max(1, displayPaths.length)) * 22);
                ctl.setProgress('Собираем ветки…', 'Ветка ' + (pi + 1) + ' из ' + displayPaths.length, pctHtml);
            }
            if (ctl && ctl.yield && (pi % 2 === 1 || displayPaths.length > 6)) await ctl.yield(0);
        }
        if (ctl && ctl.setProgress) ctl.setProgress('Строим схему волокон…', 'Кассеты, сварки и ветки сплиттеров', 70);
        if (ctl && ctl.yield) await ctl.yield(24);
        if (ctl && ctl.isCancelled && ctl.isCancelled()) return;
        bodyHtml = (typeof appendFiberTraceExtrasHtmlAsync === 'function')
            ? await appendFiberTraceExtrasHtmlAsync(bodyHtml, displayPaths, ctl)
            : ((typeof appendFiberTraceExtrasHtml === 'function')
                ? appendFiberTraceExtrasHtml(bodyHtml, displayPaths)
                : bodyHtml + ((window.FiberTrace && FiberTrace.buildTraceActionsHtml) ? FiberTrace.buildTraceActionsHtml() : ''));
        if (ctl && ctl.setProgress) ctl.setProgress('Готово', 'Открываем трассировку', 100);
        if (ctl && ctl.yield) await ctl.yield(20);
        if (ctl && ctl.isCancelled && ctl.isCancelled()) return;
        openFiberTraceModal({
            title: 'Трассировка от OLT',
            subtitle: formatOltPortDisplay(portNumber, portLabel, true) + ' · ' + oltName,
            bodyHtml: bodyHtml,
            paths: displayPaths
        });
        })();
    });
}

function pathReachesPeerNode(path, startNodeUid) {
    if (!path || !startNodeUid) return false;
    for (var i = 0; i < path.length; i++) {
        var item = path[i];
        if (item.type === 'nodeConnection' && item.node) {
            if (item.fromNode) continue;
            var uid = getObjectUniqueId(item.node);
            if (uid && uid !== startNodeUid) return true;
        }
        if (item.type === 'splitterOutputToNode' && item.nodeObj) {
            var uidSp = getObjectUniqueId(item.nodeObj);
            if (uidSp && uidSp !== startNodeUid) return true;
        }
        if (item.type === 'object' && item.objectType === 'node' && item.object) {
            var uid2 = getObjectUniqueId(item.object);
            if (uid2 && uid2 !== startNodeUid) return true;
        }
    }
    return false;
}

function filterPathsToPeerNodes(paths, startNodeObj) {
    if (!startNodeObj || !paths || paths.length <= 1) return paths;
    var startUid = getObjectUniqueId(startNodeObj);
    var peerPaths = paths.filter(function(p) { return pathReachesPeerNode(p, startUid); });
    return peerPaths.length ? peerPaths : paths;
}

function nodeTracePathScore(path, startNodeUid) {
    if (!path || !path.length) return 0;
    for (var i = path.length - 1; i >= 0; i--) {
        var item = path[i];
        if (item.type === 'nodeConnection' && item.node) {
            if (item.fromNode) continue;
            var uid = getObjectUniqueId(item.node);
            if (uid && uid !== startNodeUid) return 1000 + path.length;
            return path.length;
        }
        if (item.type === 'splitterOutputToNode' && item.nodeObj) {
            var uidSp = getObjectUniqueId(item.nodeObj);
            if (uidSp && uidSp !== startNodeUid) return 1000 + path.length;
            return path.length;
        }
        if (item.type === 'object' && item.objectType === 'node' && item.object) {
            var uid2 = getObjectUniqueId(item.object);
            if (uid2 && uid2 !== startNodeUid) return 1000 + path.length;
            return path.length;
        }
    }
    return path.length;
}

function preferNodeTracePaths(paths, startNodeObj) {
    if (!startNodeObj || !paths || paths.length <= 1) return paths;
    var startUid = getObjectUniqueId(startNodeObj);
    return paths.slice().sort(function(a, b) {
        return nodeTracePathScore(b, startUid) - nodeTracePathScore(a, startUid);
    });
}

function preferHostWorkspaceTracePaths(paths) {
    if (!paths || paths.length <= 1) return paths;
    function hostPathScore(path) {
        if (!path || !path.length) return 0;
        var score = 0;
        var st = (window.FiberTrace && FiberTrace.analyzePathStatus)
            ? FiberTrace.analyzePathStatus(path)
            : null;
        if (st && st.status === 'complete') score += 1000;
        var hasCable = false;
        for (var i = 0; i < path.length; i++) {
            var t = path[i].type;
            if (t === 'cable' || t === 'connection' || t === 'crossPortPatch') hasCable = true;
            if (t === 'onuConnection' || t === 'mediaConverterConnection' || t === 'radioBridgeConnection' ||
                t === 'nodeConnection' || t === 'oltPortConnection') {
                score += 200;
            }
        }
        if (!hasCable && score >= 200) score += 500;
        score += Math.min(path.length, 40);
        return score;
    }
    return paths.slice().sort(function(a, b) {
        return hostPathScore(b) - hostPathScore(a);
    });
}

function resolveFiberDisplayNameForTrace(cableId, fiberNumber) {
    if (!cableId || fiberNumber == null) return '';
    var cable = objects.find(function(o) {
        return o.properties && o.properties.get('type') === 'cable' && o.properties.get('uniqueId') === cableId;
    });
    if (!cable || typeof getFiberColors !== 'function') return '';
    var fibers = getFiberColors(cable);
    var fiber = fibers && fibers.find ? fibers.find(function(f) { return f.number === fiberNumber; }) : null;
    return fiber && fiber.name ? String(fiber.name) : '';
}

function showFiberTraceFromCross(startCrossObj, cableId, fiberNumber, startNodeObj = null, nodeConnMeta = null, traceOptions = null) {
    var hostTypeTitle = startCrossObj && startCrossObj.properties ? startCrossObj.properties.get('type') : '';
    var titleHost = isCrossLikeHostType(hostTypeTitle) ? 'кросса' : (isSleeveLikeHostType(hostTypeTitle) ? 'муфты' : 'объекта');
    var fiberColorName = resolveFiberDisplayNameForTrace(cableId, fiberNumber);
    var fiberLabel = 'волокно ' + fiberNumber + (fiberColorName ? ' («' + fiberColorName + '»)' : '');
    var loadingSubtitle = fiberLabel.charAt(0).toUpperCase() + fiberLabel.slice(1);
    if (startNodeObj) {
        loadingSubtitle = 'От узла «' + (startNodeObj.properties.get('name') || 'Узел') + '» · ' + fiberLabel;
    } else if (startCrossObj && startCrossObj.properties) {
        var hostLabelLoad = startCrossObj.properties.get('name') ||
            (typeof getObjectTypeName === 'function' ? getObjectTypeName(hostTypeTitle) : 'Объект');
        loadingSubtitle = 'От «' + hostLabelLoad + '» · ' + fiberLabel;
    }

    runFiberTraceWithLoading({
        title: 'Трассировка с ' + titleHost,
        subtitle: loadingSubtitle
    }, function(ctl) {
        return (async function() {
            if (ctl && ctl.setProgress) ctl.setProgress('Строим маршрут…', 'Обходим кабели и сварки', 18);
            if (ctl && ctl.yield) await ctl.yield(16);
            if (ctl && ctl.isCancelled && ctl.isCancelled()) return;

            var res = traceAllFiberPathsFromObject(startCrossObj, cableId, fiberNumber, traceOptions);

            if (res.error) {
                failFiberTraceLoading('Ошибка трассировки: ' + res.error, false);
                return;
            }

            if (ctl && ctl.setProgress) ctl.setProgress('Собираем ветки…', 'Готовим шаги маршрута', 45);
            if (ctl && ctl.yield) await ctl.yield(16);
            if (ctl && ctl.isCancelled && ctl.isCancelled()) return;

            var paths = res.paths ? res.paths.slice() : [];
            if (traceOptions && traceOptions.originNodeId && startCrossObj) {
                var peerPaths = tracePeerNodePathsOnSharedCable(startCrossObj, cableId, fiberNumber, traceOptions.originNodeId);
                if (peerPaths.length) {
                    paths = peerPaths;
                }
            }

            if (!paths.length) {
                failFiberTraceLoading('Путь не найден', true);
                return;
            }

            var nodePaths = startNodeObj ? filterPathsToPeerNodes(paths, startNodeObj) : paths;
            var sortedPaths = startNodeObj
                ? preferNodeTracePaths(nodePaths, startNodeObj)
                : preferHostWorkspaceTracePaths(nodePaths);
            var displayPaths = sortedPaths;
            var highlightPaths = sortedPaths;
            if (startNodeObj && window.FiberTrace && FiberTrace.prependNodePrefixToPath) {
                displayPaths = sortedPaths.map(function(p) {
                    if (p && p[0] && (p[0].object === startNodeObj || p[0].objectType === 'node')) {
                        return p;
                    }
                    return FiberTrace.prependNodePrefixToPath(
                        p, startNodeObj, startCrossObj, cableId, fiberNumber, nodeConnMeta
                    );
                });
                highlightPaths = displayPaths;
            }

            var traceSubtitle = loadingSubtitle;
            var bodyHtml = '';
            if (displayPaths.length > 1 && window.FiberTrace && FiberTrace.renderPathsOverviewHtml) {
                bodyHtml += FiberTrace.renderPathsOverviewHtml(displayPaths);
            }
            if (displayPaths.length > 1) {
                var stepNum = 1;
                for (var pi = 0; pi < displayPaths.length; pi++) {
                    if (ctl && ctl.isCancelled && ctl.isCancelled()) return;
                    if (pi > 0) bodyHtml += '<div class="trace-branch-separator" data-branch-index="' + pi + '">' + escapeHtml(FiberTrace.getPathEndpointLabel(displayPaths[pi])) + '</div>';
                    var pathHtml = renderOnePathToTraceHtml(displayPaths[pi], stepNum);
                    bodyHtml += '<div class="trace-branch-block" data-branch-index="' + pi + '">' + pathHtml.html + '</div>';
                    stepNum = pathHtml.nextStepNumber;
                    if (ctl && ctl.setProgress && (pi % 2 === 0 || pi === displayPaths.length - 1)) {
                        var pctHtml = 50 + Math.round(((pi + 1) / Math.max(1, displayPaths.length)) * 18);
                        ctl.setProgress('Собираем ветки…', 'Ветка ' + (pi + 1) + ' из ' + displayPaths.length, pctHtml);
                    }
                    if (ctl && ctl.yield && (pi % 2 === 1 || displayPaths.length > 6)) await ctl.yield(0);
                }
            } else {
                var pathHtmlSingle = renderOnePathToTraceHtml(displayPaths[0], 1);
                bodyHtml += pathHtmlSingle.html;
            }

            if (ctl && ctl.setProgress) ctl.setProgress('Строим схему волокон…', 'Кассеты, сварки и ветки сплиттеров', 70);
            if (ctl && ctl.yield) await ctl.yield(24);
            if (ctl && ctl.isCancelled && ctl.isCancelled()) return;

            bodyHtml = (typeof appendFiberTraceExtrasHtmlAsync === 'function')
                ? await appendFiberTraceExtrasHtmlAsync(bodyHtml, highlightPaths, ctl)
                : ((typeof appendFiberTraceExtrasHtml === 'function')
                    ? appendFiberTraceExtrasHtml(bodyHtml, highlightPaths)
                    : bodyHtml + ((window.FiberTrace && FiberTrace.buildTraceActionsHtml) ? FiberTrace.buildTraceActionsHtml() : ''));

            if (ctl && ctl.setProgress) ctl.setProgress('Готово', 'Открываем трассировку', 100);
            if (ctl && ctl.yield) await ctl.yield(20);
            if (ctl && ctl.isCancelled && ctl.isCancelled()) return;

            openFiberTraceModal({
                title: 'Трассировка с ' + titleHost,
                subtitle: traceSubtitle,
                bodyHtml: bodyHtml,
                paths: highlightPaths
            });
        })();
    });
}
