function getCableRoutePointsForTrace(cable) {
    if (!cable || !cable.properties) return null;
    var pts = getCableRoutePoints(cable);
    var spans = cable.properties.get('undergroundSpans') || [];
    if (Array.isArray(pts) && pts.length > 2 && window.CableUnderground && CableUnderground.ensureRouteIncludesUndergroundManholes) {
        return CableUnderground.ensureRouteIncludesUndergroundManholes(pts.slice(), spans);
    }
    return pts;
}

function getTraceRouteMatchFn() {
    if (typeof traceRouteObjectsMatch === 'function') return traceRouteObjectsMatch;
    return function(a, b) {
        return a === b || !!(a && b && getObjectUniqueId(a) === getObjectUniqueId(b));
    };
}

function getTracePointIndexOnRoute(pts, obj) {
    if (!pts || !obj) return -1;
    if (typeof getPointIndexOnCableRoute === 'function') return getPointIndexOnCableRoute(pts, obj);
    var routeMatch = getTraceRouteMatchFn();
    for (var i = 0; i < pts.length; i++) {
        if (routeMatch(pts[i], obj)) return i;
    }
    return -1;
}

function getNextCableRoutePointIndex(pts, currentObj, cameFrom) {
    if (!pts || !currentObj || pts.length < 2) return -1;
    var routeMatch = getTraceRouteMatchFn();
    var idx = getTracePointIndexOnRoute(pts, currentObj);
    if (idx === -1) return -1;

    var fromIdx = cameFrom ? getTracePointIndexOnRoute(pts, cameFrom) : -1;
    if (fromIdx !== -1 && fromIdx !== idx) {
        var dir = fromIdx < idx ? 1 : -1;
        var stepped = idx + dir;
        if (stepped >= 0 && stepped < pts.length) return stepped;
        return -2;
    }

    var prevIdx = idx - 1;
    var nextIdx = idx + 1;
    if (cameFrom && fromIdx !== -1) {
        if (prevIdx >= 0 && routeMatch(pts[prevIdx], cameFrom) && nextIdx < pts.length) return nextIdx;
        if (nextIdx < pts.length && routeMatch(pts[nextIdx], cameFrom) && prevIdx >= 0) return prevIdx;
    }
    if (!cameFrom || fromIdx === -1) {
        if (nextIdx < pts.length) return nextIdx;
        if (prevIdx >= 0) return prevIdx;
        return -1;
    }
    if (nextIdx < pts.length) return nextIdx;
    if (idx === pts.length - 1 || idx === 0) return -2;
    if (prevIdx >= 0) return prevIdx;
    return -1;
}

function getCableRouteEndpointBeyondPoints(cable, pts, currentObj, cameFrom) {
    if (!cable || !cable.properties || !currentObj) return null;
    var fromObj = cable.properties.get('from');
    var toObj = cable.properties.get('to');
    if (!fromObj || !toObj) return null;
    var routeMatch = getTraceRouteMatchFn();
    var curIdx = pts ? getTracePointIndexOnRoute(pts, currentObj) : -1;
    var fromIdx = cameFrom && pts ? getTracePointIndexOnRoute(pts, cameFrom) : -1;
    var movingForward;
    if (fromIdx !== -1 && curIdx !== -1) {
        movingForward = fromIdx < curIdx;
    } else if (curIdx === 0) {
        movingForward = true;
    } else if (pts && curIdx === pts.length - 1) {
        movingForward = false;
    } else {
        movingForward = true;
    }

    if (movingForward) {
        if (!routeMatch(toObj, currentObj)) return toObj;
        if (!routeMatch(fromObj, currentObj)) return fromObj;
    } else {
        if (!routeMatch(fromObj, currentObj)) return fromObj;
        if (!routeMatch(toObj, currentObj)) return toObj;
    }
    if (routeMatch(fromObj, currentObj)) return toObj;
    if (routeMatch(toObj, currentObj)) return fromObj;
    if (pts && pts.length && curIdx === pts.length - 1 && !routeMatch(toObj, pts[pts.length - 1])) return toObj;
    if (pts && curIdx === 0 && !routeMatch(fromObj, pts[0])) return fromObj;
    return null;
}

function resolveNextPointThroughWaypoint(cable, waypointObj, cameFrom) {
    if (!cable || !waypointObj) return null;
    var pts = getCableRoutePointsForTrace(cable);
    var routeMatch = getTraceRouteMatchFn();
    if (pts && pts.length >= 2) {
        var nextIdx = getNextCableRoutePointIndex(pts, waypointObj, cameFrom);
        if (nextIdx >= 0 && nextIdx < pts.length) {
            var nextPt = pts[nextIdx];
            if (nextPt && !routeMatch(nextPt, waypointObj)) return nextPt;
        }
        if (nextIdx === -2) {
            var beyond = getCableRouteEndpointBeyondPoints(cable, pts, waypointObj, cameFrom);
            if (beyond && !routeMatch(beyond, waypointObj)) return beyond;
        }
        var curIdx = getTracePointIndexOnRoute(pts, waypointObj);
        if (curIdx === 0 || curIdx === pts.length - 1) {
            var endBeyond = getCableRouteEndpointBeyondPoints(cable, pts, waypointObj, cameFrom);
            if (endBeyond && !routeMatch(endBeyond, waypointObj) && getTracePointIndexOnRoute(pts, endBeyond) === -1) {
                return endBeyond;
            }
        }
    }
    var fromObj = cable.properties.get('from');
    var toObj = cable.properties.get('to');
    if (fromObj && toObj) {
        if (routeMatch(fromObj, waypointObj)) return toObj;
        if (routeMatch(toObj, waypointObj)) return fromObj;
    }
    return null;
}

function tryAdvanceTraceAlongCableRoute(path, hostOnRoute, previousObject, currentCable, currentCableId, currentFiberNumber) {
    if (!hostOnRoute || !currentCable) return null;
    var routeMatch = getTraceRouteMatchFn();
    var fromObj = currentCable.properties.get('from');
    var toObj = currentCable.properties.get('to');
    if ((fromObj && routeMatch(fromObj, hostOnRoute)) || (toObj && routeMatch(toObj, hostOnRoute))) {
        return null;
    }
    var pts = getCableRoutePointsForTrace(currentCable);
    if (!pts || pts.length <= 2) return null;
    var hostIdx = getTracePointIndexOnRoute(pts, hostOnRoute);
    if (hostIdx <= 0 || hostIdx >= pts.length - 1) return null;
    var nextPt = resolveNextPointThroughWaypoint(currentCable, hostOnRoute, previousObject);
    if (!nextPt || !nextPt.properties) return null;
    if (routeMatch(nextPt, hostOnRoute)) return null;
    var nextType = nextPt.properties.get('type');
    path.push({
        type: 'object',
        objectType: nextType,
        objectName: nextPt.properties.get('name') || getObjectTypeName(nextType),
        object: nextPt,
        port: (nextType === 'cross')
            ? ((nextPt.properties.get('fiberPorts') || {})[currentCableId + '-' + currentFiberNumber] || null)
            : null
    });
    return { previousObject: hostOnRoute, currentObject: nextPt };
}

function findPeerNodeTargetsOnCable(startCross, cableId, fiberNumber, originNodeId) {
    var peers = [];
    var startUid = getObjectUniqueId(startCross);
    objects.forEach(function(obj) {
        if (!obj || !obj.properties) return;
        var ht = obj.properties.get('type');
        if (!isFiberHostType(ht)) return;
        if (getObjectUniqueId(obj) === startUid) return;
        var resolved = typeof resolveHostNodeConnectionAtFiber === 'function'
            ? resolveHostNodeConnectionAtFiber(obj, cableId, fiberNumber)
            : null;
        var conn = resolved && resolved.nodeConn
            ? resolved.nodeConn
            : ((obj.properties.get('nodeConnections') || {})[cableId + '-' + fiberNumber] || null);
        if (!conn || !conn.nodeId || conn.nodeId === originNodeId) return;
        var nodeObj = objects.find(function(n) {
            return n.properties && n.properties.get('type') === 'node' && n.properties.get('uniqueId') === conn.nodeId;
        });
        if (nodeObj) peers.push({ crossObj: obj, nodeObj: nodeObj, nodeConn: conn });
    });
    return peers;
}

function buildCableRouteWalkPath(startCross, endCross, cable, fiberNumber, endNodeConn) {
    var pts = getCableRoutePoints(cable);
    if (!pts || pts.length < 2 || !startCross || !endCross || !cable) return null;
    var cableId = cable.properties.get('uniqueId');
    var cableName = cable.properties.get('cableName') || getCableDescription(cable.properties.get('cableType'));
    var startIdx = getPointIndexOnCableRoute(pts, startCross);
    var endIdx = getPointIndexOnCableRoute(pts, endCross);
    if (startIdx === -1 || endIdx === -1 || startIdx === endIdx) return null;

    var path = [];
    var startType = startCross.properties.get('type');
    path.push({
        type: 'start',
        objectType: startType,
        objectName: startCross.properties.get('name') || getObjectTypeName(startType),
        object: startCross,
        port: (startType === 'cross') ? ((startCross.properties.get('fiberPorts') || {})[cableId + '-' + fiberNumber] || null) : null
    });

    var step = endIdx > startIdx ? 1 : -1;
    for (var i = startIdx; i !== endIdx; i += step) {
        var nextPt = pts[i + step];
        if (!nextPt) break;
        path.push({ type: 'cable', cableId: cableId, cableName: cableName, fiberNumber: fiberNumber, cable: cable });
        var ot = nextPt.properties.get('type');
        path.push({
            type: 'object',
            objectType: ot,
            objectName: nextPt.properties.get('name') || getObjectTypeName(ot),
            object: nextPt,
            port: (ot === 'cross') ? ((nextPt.properties.get('fiberPorts') || {})[cableId + '-' + fiberNumber] || null) : null
        });
    }

    var connectedNode = endNodeConn && endNodeConn.nodeId ? objects.find(function(n) {
        return n.properties && n.properties.get('type') === 'node' && n.properties.get('uniqueId') === endNodeConn.nodeId;
    }) : null;
    if (connectedNode) {
        path.push({
            type: 'nodeConnection',
            cableId: cableId,
            fiberNumber: fiberNumber,
            nodeName: endNodeConn.nodeName || connectedNode.properties.get('name') || 'Узел',
            cross: endCross,
            node: connectedNode
        });
        path.push({
            type: 'object',
            objectType: 'node',
            objectName: connectedNode.properties.get('name') || 'Узел сети',
            object: connectedNode
        });
    }
    return path.length > 1 ? path : null;
}

function tracePeerNodePathsOnSharedCable(startCross, cableId, fiberNumber, originNodeId) {
    var cable = objects.find(function(c) {
        return c.properties && c.properties.get('type') === 'cable' && c.properties.get('uniqueId') === cableId;
    });
    if (!cable) return [];
    var paths = [];
    findPeerNodeTargetsOnCable(startCross, cableId, fiberNumber, originNodeId).forEach(function(peer) {
        var walk = buildCableRouteWalkPath(startCross, peer.crossObj, cable, fiberNumber, peer.nodeConn);
        if (walk) paths.push(walk);
    });
    return paths;
}

function cableEndpointRole(cable, currentObj) {
    if (!cable || !currentObj) return null;
    if (typeof resolveTraceRouteObject === 'function' && currentObj.properties && currentObj.properties.get('type') === 'cabinet') {
        var cabMember = resolveTraceRouteObject(currentObj, cable, {});
        if (cabMember && cabMember !== currentObj) return cableEndpointRole(cable, cabMember);
    }
    var currentId = getObjectUniqueId(currentObj);
    var fromObj = cable.properties.get('from');
    var toObj = cable.properties.get('to');
    var matchEndpoint = typeof traceRouteObjectsMatch === 'function' ? traceRouteObjectsMatch : function(a, b) {
        return a === b || (a && b && getObjectUniqueId(a) === getObjectUniqueId(b));
    };
    if (fromObj && (matchEndpoint(fromObj, currentObj) || getObjectUniqueId(fromObj) === currentId)) return 'from';
    if (toObj && (matchEndpoint(toObj, currentObj) || getObjectUniqueId(toObj) === currentId)) return 'to';
    var memberCabId = typeof getObjectCabinetId === 'function' ? getObjectCabinetId(currentObj) : '';
    if (memberCabId) {
        if (fromObj && fromObj.properties && fromObj.properties.get('type') === 'cabinet' &&
            getObjectUniqueId(fromObj) === memberCabId) return 'from';
        if (toObj && toObj.properties && toObj.properties.get('type') === 'cabinet' &&
            getObjectUniqueId(toObj) === memberCabId) return 'to';
    }
    var currentCoords = typeof getObjectRoutingCoords === 'function'
        ? getObjectRoutingCoords(currentObj)
        : (currentObj.geometry ? currentObj.geometry.getCoordinates() : null);
    if (currentCoords) {
        if (fromObj && fromObj.geometry) {
            var fc = typeof getObjectRoutingCoords === 'function' ? getObjectRoutingCoords(fromObj) : fromObj.geometry.getCoordinates();
            if (fc && Math.abs(fc[0] - currentCoords[0]) < 0.0001 && Math.abs(fc[1] - currentCoords[1]) < 0.0001) return 'from';
        }
        if (toObj && toObj.geometry) {
            var tc = typeof getObjectRoutingCoords === 'function' ? getObjectRoutingCoords(toObj) : toObj.geometry.getCoordinates();
            if (tc && Math.abs(tc[0] - currentCoords[0]) < 0.0001 && Math.abs(tc[1] - currentCoords[1]) < 0.0001) return 'to';
        }
    }
    return null;
}

function resolveTraceOtherEnd(cable, currentObj, previousObj, traceOpts) {
    var next = getOtherEndOnCableRoute(cable, currentObj, previousObj, traceOpts);
    if (!next || typeof resolveTraceRouteObject !== 'function') return next;
    return resolveTraceRouteObject(next, cable, traceOpts || {}) || next;
}

function isTraceHopBackToPrevious(nextObj, previousObj) {
    if (!nextObj || !previousObj) return false;
    if (getObjectUniqueId(nextObj) === getObjectUniqueId(previousObj)) return true;
    if (typeof cableEndpointRepresentsOlt !== 'function') return false;
    var oltNext = cableEndpointRepresentsOlt(nextObj);
    var oltPrev = cableEndpointRepresentsOlt(previousObj);
    if (oltNext && oltPrev && getObjectUniqueId(oltNext) === getObjectUniqueId(oltPrev)) return true;
    if (oltNext && getObjectUniqueId(oltNext) === getObjectUniqueId(previousObj)) return true;
    if (oltPrev && getObjectUniqueId(oltPrev) === getObjectUniqueId(nextObj)) return true;
    return false;
}

function getOtherEndOnCableRoute(cable, currentObj, previousObj, traceOpts) {
    if (!cable || !currentObj) return null;
    traceOpts = traceOpts || {};
    var pts = getCableRoutePointsForTrace(cable);
    var fromObj = cable.properties.get('from');
    var toObj = cable.properties.get('to');
    var currentId = getObjectUniqueId(currentObj);
    var previousId = previousObj ? getObjectUniqueId(previousObj) : null;
    var endpointRole = cableEndpointRole(cable, currentObj);
    var routeMatch = getTraceRouteMatchFn();
    var finishRouteHop = function(obj) {
        if (!obj || typeof resolveTraceRouteObject !== 'function') return obj;
        return resolveTraceRouteObject(obj, cable, traceOpts) || obj;
    };

    if (pts && pts.length > 2) {
        var idx = getTracePointIndexOnRoute(pts, currentObj);
        if (idx === -1 && endpointRole) {
            var firstPt = pts[0];
            var lastPt = pts[pts.length - 1];
            var firstPtId = firstPt ? getObjectUniqueId(firstPt) : null;
            var lastPtId = lastPt ? getObjectUniqueId(lastPt) : null;
            if (endpointRole === 'from') {
                if (!previousId) {
                    if (firstPt && firstPtId !== currentId) return finishRouteHop(firstPt);
                    return finishRouteHop(pts.length > 1 ? pts[1] : (toObj || null));
                }
                if (firstPt && (routeMatch(firstPt, previousObj) || firstPtId === previousId)) {
                    return finishRouteHop(pts.length > 1 ? pts[1] : (toObj || null));
                }
                if (toObj && (routeMatch(toObj, previousObj) || getObjectUniqueId(toObj) === previousId)) return finishRouteHop(firstPt || null);
                return finishRouteHop(toObj || null);
            }
            if (endpointRole === 'to') {
                if (!previousId) {
                    if (lastPt && lastPtId !== currentId) return finishRouteHop(lastPt);
                    return finishRouteHop(pts.length > 1 ? pts[pts.length - 2] : (fromObj || null));
                }
                if (lastPt && (routeMatch(lastPt, previousObj) || lastPtId === previousId)) {
                    return finishRouteHop(pts.length > 1 ? pts[pts.length - 2] : (fromObj || null));
                }
                if (fromObj && (routeMatch(fromObj, previousObj) || getObjectUniqueId(fromObj) === previousId)) return finishRouteHop(lastPt || null);
                return finishRouteHop(fromObj || null);
            }
            return null;
        }
        if (idx === -1) return null;
        var steppedIdx = getNextCableRoutePointIndex(pts, currentObj, previousObj);
        if (steppedIdx >= 0 && steppedIdx < pts.length) return finishRouteHop(pts[steppedIdx]);
        if (steppedIdx === -2) {
            var beyond = getCableRouteEndpointBeyondPoints(cable, pts, currentObj, previousObj);
            if (beyond) return finishRouteHop(beyond);
        }
        var nextIdx = idx + 1;
        var prevIdx = idx - 1;
        if (nextIdx < pts.length) return finishRouteHop(pts[nextIdx]);
        if (prevIdx >= 0) return finishRouteHop(pts[prevIdx]);
        return null;
    }
    if (!fromObj || !toObj) return null;
    if (routeMatch(fromObj, currentObj)) return finishRouteHop(toObj);
    if (routeMatch(toObj, currentObj)) return finishRouteHop(fromObj);
    var fromId = getObjectUniqueId(fromObj);
    var toId = getObjectUniqueId(toObj);
    if (fromId === currentId) return finishRouteHop(toObj);
    if (toId === currentId) return finishRouteHop(fromObj);
    var currentCoords = typeof getObjectRoutingCoords === 'function'
        ? getObjectRoutingCoords(currentObj)
        : (currentObj.geometry ? currentObj.geometry.getCoordinates() : null);
    var fromCoords = typeof getObjectRoutingCoords === 'function'
        ? getObjectRoutingCoords(fromObj)
        : (fromObj.geometry ? fromObj.geometry.getCoordinates() : null);
    var toCoords = typeof getObjectRoutingCoords === 'function'
        ? getObjectRoutingCoords(toObj)
        : (toObj.geometry ? toObj.geometry.getCoordinates() : null);
    if (currentCoords && fromCoords && Math.abs(currentCoords[0] - fromCoords[0]) < 0.0001 && Math.abs(currentCoords[1] - fromCoords[1]) < 0.0001) return finishRouteHop(toObj);
    if (currentCoords && toCoords && Math.abs(currentCoords[0] - toCoords[0]) < 0.0001 && Math.abs(currentCoords[1] - toCoords[1]) < 0.0001) return finishRouteHop(fromObj);
    return null;
}

function getCableRoutePosition(cable, currentObj) {
    if (!cable || !currentObj) return null;
    var pts = getCableRoutePointsForTrace(cable);
    var currentId = getObjectUniqueId(currentObj);
    var routeMatch = typeof traceRouteObjectsMatch === 'function' ? traceRouteObjectsMatch : function(a, b) {
        return a === b || (a && b && getObjectUniqueId(a) === getObjectUniqueId(b));
    };
    if (!pts || pts.length < 2) {
        var fromObj = cable.properties.get('from');
        var toObj = cable.properties.get('to');
        var memberCabId = typeof getObjectCabinetId === 'function' ? getObjectCabinetId(currentObj) : '';
        if (memberCabId) {
            if (fromObj && fromObj.properties && fromObj.properties.get('type') === 'cabinet' &&
                getObjectUniqueId(fromObj) === memberCabId) {
                return { forward: toObj || null, backward: fromObj };
            }
            if (toObj && toObj.properties && toObj.properties.get('type') === 'cabinet' &&
                getObjectUniqueId(toObj) === memberCabId) {
                return { forward: fromObj || null, backward: toObj };
            }
        }
        if (fromObj && (routeMatch(fromObj, currentObj) || getObjectUniqueId(fromObj) === currentId)) {
            return { forward: toObj || null, backward: null };
        }
        if (toObj && (routeMatch(toObj, currentObj) || getObjectUniqueId(toObj) === currentId)) {
            return { forward: fromObj || null, backward: null };
        }
        return null;
    }
    var idx = -1;
    for (var i = 0; i < pts.length; i++) {
        if (routeMatch(pts[i], currentObj)) {
            idx = i;
            break;
        }
    }
    if (idx === -1) {
        var role = cableEndpointRole(cable, currentObj);
        var memberCabId = typeof getObjectCabinetId === 'function' ? getObjectCabinetId(currentObj) : '';
        var fromObj = cable.properties.get('from');
        var toObj = cable.properties.get('to');
        if (role === 'from') {
            if (memberCabId && fromObj && fromObj.properties && fromObj.properties.get('type') === 'cabinet' &&
                getObjectUniqueId(fromObj) === memberCabId) {
                return { forward: toObj || (pts.length > 1 ? pts[1] : null), backward: fromObj };
            }
            var fh = pts[0];
            return {
                forward: (fh && !routeMatch(fh, currentObj)) ? fh : (pts.length > 1 ? pts[1] : (cable.properties.get('to') || null)),
                backward: null
            };
        }
        if (role === 'to') {
            if (memberCabId && toObj && toObj.properties && toObj.properties.get('type') === 'cabinet' &&
                getObjectUniqueId(toObj) === memberCabId) {
                var backHopCab = pts.length > 1 ? pts[pts.length - 2] : cable.properties.get('from');
                return { forward: backHopCab || fromObj || null, backward: null };
            }
            var lh = pts[pts.length - 1];
            var backHop = pts.length > 1 ? pts[pts.length - 2] : cable.properties.get('from');
            if (lh && !routeMatch(lh, currentObj)) {
                return { forward: lh, backward: null };
            }
            return { forward: backHop || fromObj || null, backward: null };
        }
        return null;
    }
    return {
        forward: idx < pts.length - 1 ? pts[idx + 1] : null,
        backward: idx > 0 ? pts[idx - 1] : null
    };
}

function findNextCableThroughSupport(supportObj, excludeCable) {
    if (!supportObj) return null;
    var excludeId = excludeCable ? excludeCable.properties.get('uniqueId') : null;
    var candidates = typeof getCablesThroughSupport === 'function'
        ? getCablesThroughSupport(supportObj)
        : null;
    if (Array.isArray(candidates) && candidates.length) {
        for (var i = 0; i < candidates.length; i++) {
            var c = candidates[i];
            if (!c || !c.properties || c.properties.get('type') !== 'cable') continue;
            var cid = c.properties.get('uniqueId');
            if (excludeId && cid === excludeId) continue;
            return c;
        }
        return null;
    }
    var supportCoords = supportObj.geometry ? supportObj.geometry.getCoordinates() : null;
    var supportId = getObjectUniqueId(supportObj);
    for (var ci = 0; ci < objects.length; ci++) {
        var cable = objects[ci];
        if (!cable.properties || cable.properties.get('type') !== 'cable') continue;
        var cableId = cable.properties.get('uniqueId');
        if (excludeId && cableId === excludeId) continue;
        var fromObj = cable.properties.get('from');
        var toObj = cable.properties.get('to');
        if (!fromObj || !toObj) continue;
        if (fromObj === supportObj || toObj === supportObj) return cable;
        var fromId = getObjectUniqueId(fromObj);
        var toId = getObjectUniqueId(toObj);
        if (supportId && (fromId === supportId || toId === supportId)) return cable;
        var points = cable.properties.get('points');
        if (Array.isArray(points) && points.some(function(p) {
            return p === supportObj || (p && getObjectUniqueId(p) === supportId);
        })) return cable;
        if (supportCoords) {
            var fromCoords = fromObj.geometry ? fromObj.geometry.getCoordinates() : null;
            var toCoords = toObj.geometry ? toObj.geometry.getCoordinates() : null;
            if (fromCoords && Math.abs(fromCoords[0] - supportCoords[0]) < 0.0001 && Math.abs(fromCoords[1] - supportCoords[1]) < 0.0001) return cable;
            if (toCoords && Math.abs(toCoords[0] - supportCoords[0]) < 0.0001 && Math.abs(toCoords[1] - supportCoords[1]) < 0.0001) return cable;
        }
    }
    return null;
}

function mergeTraceOptions(base, extra) {
    var out = {};
    var b = base || {};
    var e = extra || {};
    Object.keys(b).forEach(function(k) { out[k] = b[k]; });
    Object.keys(e).forEach(function(k) { out[k] = e[k]; });
    return out;
}

function pathRecentlyEgressedSplitterOutput(path, splitterObj, cableId, fiberNumber) {
    if (!path || !path.length || !cableId) return false;
    var wantSpId = splitterObj ? getObjectUniqueId(splitterObj) : null;
    var from = Math.max(0, path.length - 8);
    for (var i = path.length - 1; i >= from; i--) {
        var step = path[i];
        if (!step) continue;
        if (step.type === 'cable' && String(step.cableId) === String(cableId) &&
            Number(step.fiberNumber) === Number(fiberNumber)) {
            for (var k = i - 1; k >= 0; k--) {
                var prev = path[k];
                if (!prev) continue;
                if (prev.type === 'object' && prev.objectType === 'splitter') {
                    if (!wantSpId || getObjectUniqueId(prev.object) === wantSpId) return true;
                    return false;
                }
                if (prev.type === 'object') return false;
            }
            return false;
        }
        if (step.type === 'splitterOutputToHost') {
            if (!wantSpId) return true;
            if (step.splitter && getObjectUniqueId(step.splitter) === wantSpId) return true;
        }
    }
    return false;
}

function isOriginNodePassthrough(nodeConn, traceOptions) {
    return !!(traceOptions && traceOptions.originNodeId && nodeConn && nodeConn.nodeId === traceOptions.originNodeId);
}

function resolveHostNodeConnectionAtFiber(hostObj, cableId, fiberNumber) {
    if (!hostObj) return null;
    var nodeConnKey = fiberConnKey(cableId, fiberNumber);
    var nodeConn = getHostAssignment(hostObj, 'nodeConnections', cableId, fiberNumber);
    if (!nodeConn) return null;
    var nodeConnCableId = cableId;
    var nodeConnFiberNumber = fiberNumber;
    var nodeConnMap = hostObj.properties.get('nodeConnections') || {};
    if (!nodeConnMap[nodeConnKey]) {
        var nodeGroup = getSplicedFiberGroup(hostObj, cableId, fiberNumber);
        for (var ngi = 0; ngi < nodeGroup.length; ngi++) {
            var ng = nodeGroup[ngi];
            var ngk = fiberConnKey(ng.cableId, ng.fiberNumber);
            if (nodeConnMap[ngk]) {
                nodeConnCableId = ng.cableId;
                nodeConnFiberNumber = ng.fiberNumber;
                break;
            }
        }
    }
    return { nodeConn: nodeConn, nodeConnCableId: nodeConnCableId, nodeConnFiberNumber: nodeConnFiberNumber, nodeConnKey: nodeConnKey };
}

function tryHandleHostNodeConnectionTrace(path, hostObj, currentCableId, currentFiberNumber, currentCable, currentObject, traceOptions) {
    var resolved = resolveHostNodeConnectionAtFiber(hostObj, currentCableId, currentFiberNumber);
    if (!resolved) return null;
    var nodeConn = resolved.nodeConn;
    var nodeConnCableId = resolved.nodeConnCableId;
    var nodeConnFiberNumber = resolved.nodeConnFiberNumber;
    var nodeConnKey = resolved.nodeConnKey;
    var connectedNode = objects.find(function(obj) {
        return obj.properties && obj.properties.get('type') === 'node' && obj.properties.get('uniqueId') === nodeConn.nodeId;
    });
    if (!connectedNode) return { action: 'break' };
    if (isOriginNodePassthrough(nodeConn, traceOptions)) {
        var passExit = typeof resolveTraceOtherEnd === 'function'
            ? resolveTraceOtherEnd(currentCable, hostObj, currentObject, { fiberKey: nodeConnKey })
            : getOtherEndOnCableRoute(currentCable, hostObj, currentObject);
        if (passExit) {
            if (path.length && path[path.length - 1].type === 'object' && path[path.length - 1].object === hostObj) {
                path.pop();
            }
            return { action: 'continue', previousObject: hostObj, currentObject: passExit };
        }
    }
    if (nodeConnCableId !== currentCableId || nodeConnFiberNumber !== currentFiberNumber) {
        var fiberLabels = hostObj.properties.get('fiberLabels') || {};
        path.push({
            type: 'connection',
            fromCableId: currentCableId,
            fromFiberNumber: currentFiberNumber,
            fromLabel: fiberLabels[nodeConnKey] || '',
            fromCableType: currentCable ? currentCable.properties.get('cableType') : null,
            toCableId: nodeConnCableId,
            toFiberNumber: nodeConnFiberNumber,
            toLabel: fiberLabels[fiberConnKey(nodeConnCableId, nodeConnFiberNumber)] || '',
            toCableType: null,
            sleeve: hostObj
        });
    }
    path.push({ type: 'nodeConnection', cableId: nodeConnCableId, fiberNumber: nodeConnFiberNumber, nodeName: nodeConn.nodeName, cross: hostObj, node: connectedNode });
    path.push({ type: 'object', objectType: 'node', objectName: connectedNode.properties.get('name') || 'Узел сети', object: connectedNode });
    return { action: 'break' };
}

function resolveTypedMapObject(type, uid) {
    if (!uid) return null;
    if (typeof getMapObjectByUid === 'function') {
        var byUid = getMapObjectByUid(uid, type);
        if (byUid) return byUid;
    }
    if (!Array.isArray(objects)) return null;
    return objects.find(function(obj) {
        return obj && obj.properties && obj.properties.get('type') === type &&
            String(obj.properties.get('uniqueId')) === String(uid);
    }) || null;
}

/** Хосты, на которых может лежать drop (ONU/МК/РМ): сам объект + соседи в ящике. */
function collectDropAssignmentHosts(hostObj) {
    var hosts = [];
    var seen = {};
    function addHost(h) {
        if (!h || !h.properties) return;
        var id = typeof getObjectUniqueId === 'function' ? getObjectUniqueId(h) : null;
        var key = id || ('h' + hosts.length);
        if (seen[key]) return;
        seen[key] = true;
        hosts.push(h);
    }
    addHost(hostObj);
    if (typeof getObjectCabinetId === 'function' && typeof getCabinetMembers === 'function') {
        var cabId = getObjectCabinetId(hostObj);
        if (cabId) {
            getCabinetMembers(cabId).forEach(function(m) {
                if (!m || !m.properties) return;
                if (typeof isFiberHostType === 'function' && isFiberHostType(m.properties.get('type'))) {
                    addHost(m);
                }
            });
        }
    }
    return hosts;
}

function fiberPairsForDropLookup(hostObj, cableId, fiberNumber) {
    var pairs = [{ cableId: cableId, fiberNumber: fiberNumber }];
    var seen = {};
    seen[String(cableId) + ':' + Number(fiberNumber)] = true;
    function addPair(cid, fn) {
        if (cid == null || fn == null || isNaN(Number(fn))) return;
        var k = String(cid) + ':' + Number(fn);
        if (seen[k]) return;
        seen[k] = true;
        pairs.push({ cableId: cid, fiberNumber: Number(fn) });
    }
    collectDropAssignmentHosts(hostObj).forEach(function(h) {
        if (typeof getSplicedFiberGroup !== 'function') return;
        var group = getSplicedFiberGroup(h, cableId, fiberNumber) || [];
        group.forEach(function(g) {
            if (g) addPair(g.cableId, g.fiberNumber);
        });
    });
    return pairs;
}

function findDropAssignmentOnHosts(hostObj, propName, cableId, fiberNumber) {
    var hosts = collectDropAssignmentHosts(hostObj);
    var pairs = fiberPairsForDropLookup(hostObj, cableId, fiberNumber);
    for (var hi = 0; hi < hosts.length; hi++) {
        for (var pi = 0; pi < pairs.length; pi++) {
            var ass = getHostAssignment(hosts[hi], propName, pairs[pi].cableId, pairs[pi].fiberNumber);
            if (ass) {
                return {
                    assignment: ass,
                    host: hosts[hi],
                    cableId: pairs[pi].cableId,
                    fiberNumber: pairs[pi].fiberNumber
                };
            }
        }
    }
    return null;
}

function findTerminalByIncomingFiber(type, hostObj, cableId, fiberNumber) {
    if (!Array.isArray(objects)) return null;
    var pairs = fiberPairsForDropLookup(hostObj, cableId, fiberNumber);
    for (var i = 0; i < objects.length; i++) {
        var obj = objects[i];
        if (!obj || !obj.properties || obj.properties.get('type') !== type) continue;
        var inc = obj.properties.get('incomingFiber');
        if (!inc || inc.cableId == null || inc.fiberNumber == null) continue;
        for (var pi = 0; pi < pairs.length; pi++) {
            if (String(inc.cableId) === String(pairs[pi].cableId) &&
                Number(inc.fiberNumber) === Number(pairs[pi].fiberNumber)) {
                return {
                    object: obj,
                    cableId: pairs[pi].cableId,
                    fiberNumber: pairs[pi].fiberNumber
                };
            }
        }
    }
    return null;
}

function tryAppendHostDropTerminals(path, hostObj, cableId, fiberNumber) {
    if (!hostObj || !path) return false;

    var onuHit = findDropAssignmentOnHosts(hostObj, 'onuConnections', cableId, fiberNumber);
    if (onuHit && onuHit.assignment && onuHit.assignment.onuId) {
        var connectedOnu = resolveTypedMapObject('onu', onuHit.assignment.onuId);
        if (connectedOnu) {
            var routeIdsDrop = onuHit.assignment.routeIds || [];
            var distanceMDrop = typeof measureHostToOnuDropDistanceM === 'function'
                ? measureHostToOnuDropDistanceM(onuHit.host || hostObj, connectedOnu, routeIdsDrop)
                : 0;
            path.push({
                type: 'onuConnection',
                cableId: onuHit.cableId,
                fiberNumber: onuHit.fiberNumber,
                onuName: onuHit.assignment.onuName || 'ONU',
                cross: onuHit.host || hostObj,
                onu: connectedOnu,
                routeIds: routeIdsDrop,
                distanceM: distanceMDrop,
                segmentLengthM: distanceMDrop
            });
            path.push({
                type: 'object',
                objectType: 'onu',
                objectName: connectedOnu.properties.get('name') || 'ONU',
                object: connectedOnu
            });
            return true;
        }
    } else {
        var onuByInc = findTerminalByIncomingFiber('onu', hostObj, cableId, fiberNumber);
        if (onuByInc && onuByInc.object) {
            path.push({
                type: 'onuConnection',
                cableId: onuByInc.cableId,
                fiberNumber: onuByInc.fiberNumber,
                onuName: onuByInc.object.properties.get('name') || 'ONU',
                cross: hostObj,
                onu: onuByInc.object,
                routeIds: [],
                distanceM: 0,
                segmentLengthM: 0
            });
            path.push({
                type: 'object',
                objectType: 'onu',
                objectName: onuByInc.object.properties.get('name') || 'ONU',
                object: onuByInc.object
            });
            return true;
        }
    }

    var mcHit = findDropAssignmentOnHosts(hostObj, 'mediaConverterConnections', cableId, fiberNumber);
    if (mcHit && mcHit.assignment && mcHit.assignment.mediaConverterId) {
        var connectedMc = resolveTypedMapObject('mediaConverter', mcHit.assignment.mediaConverterId);
        if (connectedMc) {
            path.push({
                type: 'mediaConverterConnection',
                cableId: mcHit.cableId,
                fiberNumber: mcHit.fiberNumber,
                mediaConverterName: mcHit.assignment.mediaConverterName || 'Медиаконвертер',
                cross: mcHit.host || hostObj,
                mediaConverter: connectedMc
            });
            path.push({
                type: 'object',
                objectType: 'mediaConverter',
                objectName: connectedMc.properties.get('name') || 'Медиаконвертер',
                object: connectedMc,
                port: null
            });
            return true;
        }
    }
    var mcByInc = findTerminalByIncomingFiber('mediaConverter', hostObj, cableId, fiberNumber);
    if (mcByInc && mcByInc.object) {
        path.push({
            type: 'mediaConverterConnection',
            cableId: mcByInc.cableId,
            fiberNumber: mcByInc.fiberNumber,
            mediaConverterName: mcByInc.object.properties.get('name') || 'Медиаконвертер',
            cross: hostObj,
            mediaConverter: mcByInc.object
        });
        path.push({
            type: 'object',
            objectType: 'mediaConverter',
            objectName: mcByInc.object.properties.get('name') || 'Медиаконвертер',
            object: mcByInc.object,
            port: null
        });
        return true;
    }

    var rbHit = findDropAssignmentOnHosts(hostObj, 'radioBridgeConnections', cableId, fiberNumber);
    if (rbHit && rbHit.assignment && rbHit.assignment.radioBridgeId) {
        var connectedRb = resolveTypedMapObject('radioBridge', rbHit.assignment.radioBridgeId);
        if (connectedRb) {
            path.push({
                type: 'radioBridgeConnection',
                cableId: rbHit.cableId,
                fiberNumber: rbHit.fiberNumber,
                radioBridgeName: rbHit.assignment.radioBridgeName || 'Радиомост',
                cross: rbHit.host || hostObj,
                radioBridge: connectedRb
            });
            path.push({
                type: 'object',
                objectType: 'radioBridge',
                objectName: connectedRb.properties.get('name') || 'Радиомост',
                object: connectedRb,
                port: null
            });
            return true;
        }
    } else {
        var rbByInc = findTerminalByIncomingFiber('radioBridge', hostObj, cableId, fiberNumber);
        if (rbByInc && rbByInc.object) {
            path.push({
                type: 'radioBridgeConnection',
                cableId: rbByInc.cableId,
                fiberNumber: rbByInc.fiberNumber,
                radioBridgeName: rbByInc.object.properties.get('name') || 'Радиомост',
                cross: hostObj,
                radioBridge: rbByInc.object
            });
            path.push({
                type: 'object',
                objectType: 'radioBridge',
                objectName: rbByInc.object.properties.get('name') || 'Радиомост',
                object: rbByInc.object,
                port: null
            });
            return true;
        }
    }
    return false;
}

function buildHostLocalTerminalPath(startObject, cableId, fiberNumber) {
    if (!startObject || !startObject.properties || !isFiberHostType(startObject.properties.get('type'))) return null;
    var startType = startObject.properties.get('type');
    var startName = startObject.properties.get('name') || getObjectTypeName(startType);
    var startPort = (startType === 'cross')
        ? ((startObject.properties.get('fiberPorts') || {})[cableId + '-' + fiberNumber] || null)
        : null;
    var path = [{
        type: 'start',
        objectType: startType,
        objectName: startName,
        object: startObject,
        port: startPort
    }];
    if (tryAppendHostDropTerminals(path, startObject, cableId, fiberNumber)) {
        return path.length > 1 ? path : null;
    }
    var nodeTrace = tryHandleHostNodeConnectionTrace(path, startObject, cableId, fiberNumber, null, null, null);
    if (nodeTrace && nodeTrace.action === 'break' && path.length > 1) return path;

    var spHit = typeof findSplitterOnHostFiber === 'function'
        ? findSplitterOnHostFiber(startObject, cableId, fiberNumber, null)
        : null;
    if (spHit && spHit.splitter) {
        var spObj = spHit.splitter;
        if (typeof syncSplitterInputFromHost === 'function') syncSplitterInputFromHost(spObj);
        path.push({
            type: 'splitterConnection',
            sleeve: startObject,
            splitter: spObj,
            cableId: cableId,
            fiberNumber: fiberNumber
        });
        path.push({
            type: 'object',
            objectType: 'splitter',
            objectName: spObj.properties.get('name') || 'Сплиттер',
            object: spObj,
            port: null
        });
        var outs = spObj.properties.get('outputConnections') || [];
        if (outs.length && typeof appendSplitterDirectOutputSteps === 'function') {
            appendSplitterDirectOutputSteps(path, spObj, outs, null);
        }
        return path.length > 1 ? path : null;
    }

    var oltDirect = typeof getHostFiberMapEntry === 'function'
        ? getHostFiberMapEntry(startObject, 'oltConnections', cableId, fiberNumber)
        : null;
    if (!oltDirect) {
        var oltAss = typeof getFiberOltAssignment === 'function'
            ? getFiberOltAssignment(startObject, cableId, fiberNumber)
            : null;
        if (oltAss && oltAss.oltId && !oltAss.inheritedFromNetwork && !oltAss.physicalCableOnly) {
            oltDirect = oltAss;
        }
    }
    if (oltDirect && oltDirect.oltId) {
        var oltObj = objects.find(function(o) {
            return o.properties && o.properties.get('type') === 'olt' && o.properties.get('uniqueId') === oltDirect.oltId;
        });
        if (oltObj) {
            var feederCable = objects.find(function(c) {
                return c.properties && c.properties.get('type') === 'cable' &&
                    c.properties.get('uniqueId') === cableId;
            });
            var physicalFeeder = false;
            if (feederCable && typeof getOltAtHostCableEnd === 'function') {
                var endInfo = getOltAtHostCableEnd(startObject, cableId);
                physicalFeeder = !!(endInfo && String(endInfo.oltId) === String(oltDirect.oltId));
            } else if (feederCable && typeof getOtherEndOfCable === 'function') {
                var otherEnd = getOtherEndOfCable(feederCable, startObject);
                if (otherEnd && typeof cableEndpointRepresentsOlt === 'function') {
                    var oltAtEnd = cableEndpointRepresentsOlt(otherEnd);
                    physicalFeeder = !!(oltAtEnd && getObjectUniqueId(oltAtEnd) === oltDirect.oltId);
                }
            }
            if (physicalFeeder) return null;

            var oltPort = null;
            var oltIncoming = !!oltDirect.incoming;
            if (!oltIncoming && oltDirect.portNumber != null) oltPort = oltDirect.portNumber;
            path.push({
                type: 'oltPortConnection',
                cableId: cableId,
                fiberNumber: fiberNumber,
                oltName: oltObj.properties.get('name') || 'OLT',
                portNumber: oltPort,
                portLabel: oltPort != null ? getOltPortLabel(oltObj, oltPort) : '',
                incoming: oltIncoming,
                olt: oltObj
            });
            path.push({
                type: 'object',
                objectType: 'olt',
                objectName: oltObj.properties.get('name') || 'OLT',
                object: oltObj,
                port: null
            });
            return path;
        }
    }
    return null;
}

function traceFiberPathFromObject(startObject, startCableId, startFiberNumber, traceOptions) {
    traceOptions = traceOptions || {};
    const path = [];
    const visitedFibers = new Set();
    const visitedObjects = new Set();
    const visitedPatchKeys = new Set();

    function findCableById(cableId) {
        return objects.find(obj => 
            obj.properties && 
            obj.properties.get('type') === 'cable' &&
            obj.properties.get('uniqueId') === cableId
        );
    }

    function findFiberConnection(cableId, fiberNumber, sleeveObj) {
        if (typeof getSplicedFiberGroup === 'function') {
            const group = getSplicedFiberGroup(sleeveObj, cableId, fiberNumber);
            const fn = Number(fiberNumber);
            for (let i = 0; i < group.length; i++) {
                const g = group[i];
                if (String(g.cableId) !== String(cableId) || Number(g.fiberNumber) !== fn) {
                    var gKey = String(g.cableId) + '-' + Number(g.fiberNumber);
                    /* Не прыгать обратно на уже пройденную жилу (пинг-понг сварки на кроссе) */
                    if (visitedFibers.has(gKey)) continue;
                    return { cableId: g.cableId, fiberNumber: Number(g.fiberNumber) };
                }
            }
            return null;
        }
        const connections = sleeveObj.properties.get('fiberConnections') || [];
        const fn2 = Number(fiberNumber);
        for (const conn of connections) {
            if (!conn || !conn.from || !conn.to) continue;
            var peer = null;
            if (String(conn.from.cableId) === String(cableId) && Number(conn.from.fiberNumber) === fn2) {
                peer = { cableId: conn.to.cableId, fiberNumber: Number(conn.to.fiberNumber) };
            } else if (String(conn.to.cableId) === String(cableId) && Number(conn.to.fiberNumber) === fn2) {
                peer = { cableId: conn.from.cableId, fiberNumber: Number(conn.from.fiberNumber) };
            }
            if (!peer) continue;
            if (visitedFibers.has(String(peer.cableId) + '-' + Number(peer.fiberNumber))) continue;
            return peer;
        }
        return null;
    }

    function getOtherEnd(cable, currentObj, previousObj) {
        return resolveTraceOtherEnd(cable, currentObj, previousObj, {
            fiberKey: currentCableId + '-' + currentFiberNumber
        });
    }

    /**
     * После сварки/mate/panel-hop на хосте: пометить входную жилу и сразу уйти
     * по новому кабелю. Иначе early-block снова берёт обратную сварку и трасса
     * зацикливается на первом кроссе (OLT→кросс + «ВЕТВЬ ж1→ж2»).
     */
    function egressAfterHostFiberHop(hostObj, fromCableId, fromFiberNumber, toCable, toCableId, toFiberNumber, hopMeta) {
        if (!hostObj || !toCable || toCableId == null || toFiberNumber == null) return false;
        visitedFibers.add(String(fromCableId) + '-' + Number(fromFiberNumber));
        var fiberLabelsHop = hostObj.properties.get('fiberLabels') || {};
        var hopStep = {
            type: 'connection',
            fromCableId: fromCableId,
            fromFiberNumber: fromFiberNumber,
            fromLabel: fiberLabelsHop[fromCableId + '-' + fromFiberNumber] || '',
            fromCableType: currentCable ? currentCable.properties.get('cableType') : null,
            toCableId: toCableId,
            toFiberNumber: toFiberNumber,
            toLabel: fiberLabelsHop[toCableId + '-' + toFiberNumber] || '',
            toCableType: toCable.properties.get('cableType'),
            sleeve: hostObj
        };
        if (hopMeta) {
            Object.keys(hopMeta).forEach(function(k) { hopStep[k] = hopMeta[k]; });
        }
        path.push(hopStep);

        currentCableId = toCableId;
        currentFiberNumber = toFiberNumber;
        currentCable = toCable;

        var far = resolveTraceOtherEnd(toCable, hostObj, null, {
            fiberKey: toCableId + '-' + toFiberNumber
        });
        if (!far && typeof getOtherEndOfCable === 'function') {
            far = getOtherEndOfCable(toCable, hostObj);
        }
        if (far && getObjectUniqueId(far) !== getObjectUniqueId(hostObj) &&
            !(previousObject && isTraceHopBackToPrevious(far, previousObject)) &&
            !visitedObjects.has(getObjectUniqueId(far))) {
            path.push({
                type: 'cable',
                cableId: toCableId,
                cableName: toCable.properties.get('cableName') ||
                    getCableDescription(toCable.properties.get('cableType')),
                fiberNumber: toFiberNumber,
                cable: toCable
            });
            path.push({
                type: 'object',
                objectType: far.properties.get('type'),
                objectName: far.properties.get('name') || getObjectTypeName(far.properties.get('type')),
                object: far,
                port: (far.properties.get('type') === 'cross')
                    ? ((far.properties.get('fiberPorts') || {})[toCableId + '-' + toFiberNumber] || null)
                    : null
            });
            previousObject = hostObj;
            currentObject = far;
            afterSplitterInputBranch = true;
            return true;
        }

        /*
         * Кабель не увёл с хоста (нет from/to) — остаёмся здесь на новой жиле.
         * Не ставим afterSplitterInputBranch: хост уже visited, иначе сразу break.
         * currentObject = хост (важно при вызове из arrival, где current ещё «предыдущий»).
         */
        currentObject = hostObj;
        return true;
    }

    const startCable = findCableById(startCableId);
    if (!startCable) return { path: [], error: 'Кабель не найден' };

        const startObjectId = getObjectUniqueId(startObject);
    const startObjType = startObject.properties.get('type');
    const startObjName = startObject.properties.get('name') || getObjectTypeName(startObjType);

    const startPort = (startObjType === 'cross') ? ((startObject.properties.get('fiberPorts') || {})[`${startCableId}-${startFiberNumber}`] || null) : null;
    path.push({
        type: 'start',
        objectType: startObjType,
        objectName: startObjName,
        object: startObject,
        port: startPort
    });

        visitedObjects.add(startObjectId);

    let currentCableId = startCableId;
    let currentFiberNumber = startFiberNumber;
    let currentCable = startCable;
    let currentObject = startObject;
    let previousObject = traceOptions.initialPreviousObject || null;

        const maxIterations = 100;
    let iterations = 0;
    var afterSplitterInputBranch = false;
    var allowHostRevisitFromSplitter = false;
    var originCableExitUsed = false;
    var nextObject;

        while (iterations < maxIterations) {
        iterations++;

        if (afterSplitterInputBranch) {
            afterSplitterInputBranch = false;
            nextObject = currentObject;
        } else {
            if (traceOptions.traceTowardOnu) {
                var hostTowardType = currentObject.properties.get('type');
                if (isFiberHostType(hostTowardType)) {
                    if (traceOptions.targetOnuId) {
                        if (typeof tryAppendOnuAtHostForTrace === 'function' &&
                            tryAppendOnuAtHostForTrace(path, currentObject, currentCableId, currentFiberNumber, traceOptions.targetOnuId)) {
                            break;
                        }
                        var onuConnEarly = getHostAssignment(currentObject, 'onuConnections', currentCableId, currentFiberNumber);
                        if (onuConnEarly && String(onuConnEarly.onuId) === String(traceOptions.targetOnuId)) {
                            var onuEarly = objects.find(function(o) {
                                return o.properties && o.properties.get('type') === 'onu' && o.properties.get('uniqueId') === onuConnEarly.onuId;
                            });
                            if (onuEarly) {
                                path.push({ type: 'onuConnection', cableId: currentCableId, fiberNumber: currentFiberNumber, onuName: onuConnEarly.onuName || 'ONU', cross: currentObject, onu: onuEarly });
                                path.push({ type: 'object', objectType: 'onu', objectName: onuEarly.properties.get('name') || 'ONU', object: onuEarly });
                                break;
                            }
                        }
                    }
                    var scEntryEarly = getHostAssignment(currentObject, 'splitterConnections', currentCableId, currentFiberNumber);
                    var spObjEarly = null;
                    if (scEntryEarly && scEntryEarly.splitterId) {
                        spObjEarly = resolveSplitterObject(scEntryEarly.splitterId);
                    } else if (typeof findSplitterOnHostFiber === 'function') {
                        var spHostEarly = findSplitterOnHostFiber(
                            currentObject, currentCableId, currentFiberNumber, traceOptions.targetOnuId
                        );
                        if (spHostEarly && spHostEarly.splitter) spObjEarly = spHostEarly.splitter;
                    }
                    if (spObjEarly) {
                        var spInEarly = spObjEarly.properties.get('inputFiber') ||
                            (typeof getSplitterRootInputFiber === 'function' ? getSplitterRootInputFiber(spObjEarly) : null);
                        if (!spInEarly || spInEarly.cableId == null) {
                            try {
                                spObjEarly.properties.set('inputFiber', {
                                    cableId: currentCableId,
                                    fiberNumber: currentFiberNumber
                                });
                            } catch (eSpIn) { /* ignore */ }
                        }
                        var cableToSpEarly = findCableById(currentCableId);
                        var splitterEndEarly = cableToSpEarly ? getOtherEnd(cableToSpEarly, currentObject) : null;
                        var isPhysSpEarly = splitterEndEarly && getObjectUniqueId(splitterEndEarly) === getObjectUniqueId(spObjEarly);
                        if (cableToSpEarly) {
                            if (isPhysSpEarly) {
                                path.push({ type: 'cable', cableId: currentCableId, cableName: cableToSpEarly.properties.get('cableName') || getCableDescription(cableToSpEarly.properties.get('cableType')), fiberNumber: currentFiberNumber, cable: cableToSpEarly });
                            } else {
                                path.push({ type: 'splitterConnection', sleeve: currentObject, splitter: spObjEarly, cableId: currentCableId, fiberNumber: currentFiberNumber });
                            }
                        } else {
                            path.push({ type: 'splitterConnection', sleeve: currentObject, splitter: spObjEarly, cableId: currentCableId, fiberNumber: currentFiberNumber });
                        }
                        path.push({ type: 'object', objectType: 'splitter', objectName: spObjEarly.properties.get('name') || 'Сплиттер', object: spObjEarly, port: null });
                        currentObject = spObjEarly;
                        afterSplitterInputBranch = true;
                        continue;
                    }
                    /* GPON feeder: сначала патч/сварка кросса, потом drop — иначе ствол OLT→кросс→кабель обрывается */
                    if (hostTowardType === 'cross' && typeof applyCrossPortPatchTraceContinuation === 'function') {
                        var patchEarly = applyCrossPortPatchTraceContinuation(
                            path, currentObject, currentCableId, currentFiberNumber, currentCable, visitedPatchKeys
                        );
                        if (patchEarly) {
                            if (patchEarly.break) break;
                            currentCableId = patchEarly.currentCableId;
                            currentFiberNumber = patchEarly.currentFiberNumber;
                            currentObject = patchEarly.currentObject;
                            previousObject = patchEarly.previousObject;
                            currentCable = findCableById(currentCableId);
                            afterSplitterInputBranch = true;
                            continue;
                        }
                    }
                    var spliceEarly = findFiberConnection(currentCableId, currentFiberNumber, currentObject);
                    if (spliceEarly) {
                        var nextCableEarly = findCableById(spliceEarly.cableId);
                        if (nextCableEarly && egressAfterHostFiberHop(
                            currentObject, currentCableId, currentFiberNumber,
                            nextCableEarly, spliceEarly.cableId, spliceEarly.fiberNumber
                        )) {
                            continue;
                        }
                    }
                    /* Drop (ONU/МК/РМ) после продолжения по кроссу — иначе конец на кассете вместо МК */
                    if (tryAppendHostDropTerminals(path, currentObject, currentCableId, currentFiberNumber)) {
                        break;
                    }
                    var hostNodeEarly = tryHandleHostNodeConnectionTrace(
                        path, currentObject, currentCableId, currentFiberNumber, currentCable, previousObject, traceOptions
                    );
                    if (hostNodeEarly) {
                        if (hostNodeEarly.action === 'continue') {
                            previousObject = hostNodeEarly.previousObject;
                            currentObject = hostNodeEarly.currentObject;
                            continue;
                        }
                        break;
                    }
                    if (hostTowardType === 'cross' && typeof getCrossPortMateFibers === 'function') {
                        var matesEarly = getCrossPortMateFibers(currentObject, currentCableId, currentFiberNumber);
                        if (matesEarly && matesEarly.length) {
                            for (var mi = 0; mi < matesEarly.length; mi++) {
                                var mate0 = matesEarly[mi];
                                if (!mate0) continue;
                                var mateKey = String(mate0.cableId) + '-' + Number(mate0.fiberNumber);
                                if (visitedFibers.has(mateKey)) continue;
                                var mateCable = findCableById(mate0.cableId);
                                if (mateCable && egressAfterHostFiberHop(
                                    currentObject, currentCableId, currentFiberNumber,
                                    mateCable, mate0.cableId, mate0.fiberNumber, { gponMateHop: true }
                                )) {
                                    break;
                                }
                            }
                            if (mi < matesEarly.length) continue;
                        }
                    }
                    /* GPON ODF: перемычка/trunk на другом порте той же панели */
                    if (hostTowardType === 'cross' && typeof findGponCrossPanelOutbound === 'function') {
                        var panelOuts = findGponCrossPanelOutbound(
                            currentObject, currentCableId, currentFiberNumber
                        ) || [];
                        for (var poi = 0; poi < panelOuts.length; poi++) {
                            var bestOut = panelOuts[poi];
                            if (!bestOut || bestOut.score < 25) continue;
                            var outKey = String(bestOut.cableId) + '-' + Number(bestOut.fiberNumber);
                            if (visitedFibers.has(outKey)) continue;
                            var outCab = findCableById(bestOut.cableId);
                            if (!outCab) continue;
                            if (egressAfterHostFiberHop(
                                currentObject, currentCableId, currentFiberNumber,
                                outCab, bestOut.cableId, bestOut.fiberNumber,
                                { gponPanelHop: bestOut.via || true }
                            )) {
                                break;
                            }
                        }
                        if (poi < panelOuts.length) continue;
                    }
                    if (previousObject && currentCable) {
                        var backHopEarly = getOtherEnd(currentCable, currentObject, previousObject);
                        if (backHopEarly && isTraceHopBackToPrevious(backHopEarly, previousObject)) {
                            break;
                        }
                    }
                }
            }
            const cableName = currentCable.properties.get('cableName') || getCableDescription(currentCable.properties.get('cableType'));
            path.push({
                type: 'cable',
                cableId: currentCableId,
                cableName: cableName,
                fiberNumber: currentFiberNumber,
                cable: currentCable
            });

            nextObject = getOtherEnd(currentCable, currentObject, previousObject);

                        if (!nextObject) break;

            if (previousObject && isTraceHopBackToPrevious(nextObject, previousObject)) {
                path.pop();
                break;
            }

                        path.push({
                type: 'object',
                objectType: nextObject.properties.get('type'),
                objectName: nextObject.properties.get('name') || getObjectTypeName(nextObject.properties.get('type')),
                object: nextObject,
                port: (nextObject.properties.get('type') === 'cross') ? ((nextObject.properties.get('fiberPorts') || {})[currentCableId + '-' + currentFiberNumber] || null) : null
            });
        }

                const nextObjectId = getObjectUniqueId(nextObject);
        var nextObjTypeEarly = nextObject.properties.get('type');
        if (visitedObjects.has(nextObjectId)) {
            if (allowHostRevisitFromSplitter && isFiberHostType(nextObjTypeEarly)) {
                allowHostRevisitFromSplitter = false;
                previousObject = currentObject;
                currentObject = nextObject;
            } else if (traceOptions.originNodeId && (traceOptions.startHostId || traceOptions.startCrossId) && nextObjectId === (traceOptions.startHostId || traceOptions.startCrossId)) {
                if (originCableExitUsed) break;
                var exitOnOriginCross = getOtherEnd(currentCable, nextObject, currentObject);
                var exitId = exitOnOriginCross ? getObjectUniqueId(exitOnOriginCross) : null;
                if (exitOnOriginCross && exitId && !visitedObjects.has(exitId)) {
                    originCableExitUsed = true;
                    if (path.length && path[path.length - 1].type === 'object' && path[path.length - 1].object === nextObject) {
                        path.pop();
                    }
                    previousObject = nextObject;
                    currentObject = exitOnOriginCross;
                    continue;
                }
                break;
            } else {
                break;
            }
        } else {
            visitedObjects.add(nextObjectId);
        }

                var objType = nextObjTypeEarly;
        var objName = nextObject.properties.get('name') || getObjectTypeName(objType);

        if (objType === 'cabinet' && typeof resolveTraceRouteObject === 'function') {
            var resolvedCabHost = resolveTraceRouteObject(nextObject, currentCable, {
                fiberKey: currentCableId + '-' + currentFiberNumber
            });
            if (!resolvedCabHost && typeof findCabinetMemberOnCable === 'function') {
                resolvedCabHost = findCabinetMemberOnCable(nextObject, currentCable, {
                    fiberKey: currentCableId + '-' + currentFiberNumber
                });
            }
            if (!resolvedCabHost) break;
            if (path.length && path[path.length - 1].type === 'object' && path[path.length - 1].object === nextObject) {
                path[path.length - 1] = {
                    type: 'object',
                    objectType: resolvedCabHost.properties.get('type'),
                    objectName: resolvedCabHost.properties.get('name') || getObjectTypeName(resolvedCabHost.properties.get('type')),
                    object: resolvedCabHost,
                    port: (resolvedCabHost.properties.get('type') === 'cross')
                        ? ((resolvedCabHost.properties.get('fiberPorts') || {})[currentCableId + '-' + currentFiberNumber] || null)
                        : null
                };
            }
            nextObject = resolvedCabHost;
            objType = resolvedCabHost.properties.get('type');
            objName = resolvedCabHost.properties.get('name') || getObjectTypeName(objType);
        }

        if (objType === 'splitter') {
            syncSplitterInputFromHost(nextObject);
            var inputFiber = nextObject.properties.get('inputFiber') || getSplitterRootInputFiber(nextObject) || null;
            if ((!inputFiber || inputFiber.cableId == null) && traceOptions.traceTowardOnu) {
                inputFiber = { cableId: currentCableId, fiberNumber: currentFiberNumber };
                try {
                    nextObject.properties.set('inputFiber', inputFiber);
                } catch (eIn2) { /* ignore */ }
            }
            const outputConnections = nextObject.properties.get('outputConnections') || [];
            var isInputFiber = !!(inputFiber && inputFiber.cableId &&
                String(inputFiber.cableId) === String(currentCableId) &&
                Number(inputFiber.fiberNumber) === Number(currentFiberNumber));
            if (!isInputFiber && traceOptions.traceTowardOnu &&
                (!inputFiber || inputFiber.cableId == null ||
                    (String(inputFiber.cableId) === String(currentCableId) &&
                        Number(inputFiber.fiberNumber) === Number(currentFiberNumber)))) {
                isInputFiber = true;
            }
            const outputIndexByCable = outputConnections.findIndex(function(o) {
                return o && o.cableId && String(o.cableId) === String(currentCableId) &&
                    Number(o.fiberNumber) === Number(currentFiberNumber);
            });
            if (isInputFiber && outputConnections.length > 0) {
                var preferredOut = null;
                if (traceOptions.targetOnuId) {
                    preferredOut = outputConnections.find(function(o) {
                        return o && o.onuId === traceOptions.targetOnuId;
                    });
                }
                const firstOutWithCable = preferredOut || outputConnections.find(function(o) { return o && o.cableId; });
                if (firstOutWithCable) {
                    const outPeer = resolveSplitterOutputPeer(nextObject, firstOutWithCable);
                    if (outPeer) {
                        const otherEnd = outPeer.host;
                        const outCable = outPeer.cable;
                        path.push({ type: 'cable', cableId: firstOutWithCable.cableId, cableName: outCable.properties.get('cableName') || getCableDescription(outCable.properties.get('cableType')), fiberNumber: firstOutWithCable.fiberNumber, cable: outCable });
                        path.push({ type: 'object', objectType: otherEnd.properties.get('type'), objectName: otherEnd.properties.get('name') || getObjectTypeName(otherEnd.properties.get('type')), object: otherEnd, port: (otherEnd.properties.get('type') === 'cross') ? ((otherEnd.properties.get('fiberPorts') || {})[firstOutWithCable.cableId + '-' + firstOutWithCable.fiberNumber] || null) : null });
                        currentCableId = firstOutWithCable.cableId;
                        currentFiberNumber = firstOutWithCable.fiberNumber;
                        currentCable = outCable;
                        currentObject = otherEnd;
                        afterSplitterInputBranch = true;
                        allowHostRevisitFromSplitter = !!isFiberHostType(otherEnd.properties.get('type'));
                    }
                } else {
                    var directOut = appendSplitterDirectOutputSteps(path, nextObject, outputConnections, traceOptions.targetOnuId);
                    if (directOut === true) {
                        break;
                    }
                    if (directOut && directOut.childSplitter) {
                        currentObject = directOut.childSplitter;
                        currentCableId = directOut.childInput.cableId;
                        currentFiberNumber = directOut.childInput.fiberNumber;
                        currentCable = findCableById(directOut.childInput.cableId);
                        afterSplitterInputBranch = true;
                    } else if (directOut && directOut.crossHost) {
                        currentObject = directOut.crossHost;
                        currentCableId = directOut.cableId;
                        currentFiberNumber = directOut.fiberNumber;
                        currentCable = findCableById(directOut.cableId);
                        afterSplitterInputBranch = true;
                        allowHostRevisitFromSplitter = true;
                        if (typeof applyCrossPortPatchTraceContinuation === 'function') {
                            var patchContSp = applyCrossPortPatchTraceContinuation(path, directOut.crossHost, directOut.cableId, directOut.fiberNumber, currentCable, visitedPatchKeys, directOut.crossPort);
                            if (patchContSp) {
                                if (patchContSp.break) {
                                    currentObject = null;
                                    break;
                                }
                                currentCableId = patchContSp.currentCableId;
                                currentFiberNumber = patchContSp.currentFiberNumber;
                                currentObject = patchContSp.currentObject;
                                previousObject = patchContSp.previousObject;
                                currentCable = findCableById(currentCableId);
                            }
                        }
                    } else if (traceOptions.traceTowardOnu) {
                        /* Пришли на вход: пустые/свободные OUT — конец на сплиттере, не разворот по feeder */
                        break;
                    } else {
                        var inCable = findCableById(inputFiber.cableId);
                        var inputOtherEnd = inCable ? getOtherEndForSplitterCable(inCable, nextObject, inputFiber.cableId, inputFiber.fiberNumber) : null;
                        if (inputOtherEnd) {
                            path.push({ type: 'cable', cableId: inputFiber.cableId, cableName: inCable.properties.get('cableName') || getCableDescription(inCable.properties.get('cableType')), fiberNumber: inputFiber.fiberNumber, cable: inCable });
                            path.push({ type: 'object', objectType: inputOtherEnd.properties.get('type'), objectName: inputOtherEnd.properties.get('name') || getObjectTypeName(inputOtherEnd.properties.get('type')), object: inputOtherEnd, port: (inputOtherEnd.properties.get('type') === 'cross') ? ((inputOtherEnd.properties.get('fiberPorts') || {})[inputFiber.cableId + '-' + inputFiber.fiberNumber] || null) : null });
                            currentCableId = inputFiber.cableId;
                            currentFiberNumber = inputFiber.fiberNumber;
                            currentCable = inCable;
                            currentObject = inputOtherEnd;
                            afterSplitterInputBranch = true;
                            allowHostRevisitFromSplitter = !!isFiberHostType(inputOtherEnd.properties.get('type'));
                        } else {
                            currentObject = null;
                            break;
                        }
                    }
                }
            } else if (inputFiber && outputIndexByCable >= 0) {
                const inCable = findCableById(inputFiber.cableId);
                if (inCable) {
                    const inputOtherEnd = getOtherEndForSplitterCable(inCable, nextObject, inputFiber.cableId, inputFiber.fiberNumber);
                    if (inputOtherEnd) {
                        path.push({
                            type: 'cable',
                            cableId: inputFiber.cableId,
                            cableName: inCable.properties.get('cableName') || getCableDescription(inCable.properties.get('cableType')),
                            fiberNumber: inputFiber.fiberNumber,
                            cable: inCable
                        });
                        path.push({
                            type: 'object',
                            objectType: inputOtherEnd.properties.get('type'),
                            objectName: inputOtherEnd.properties.get('name') || getObjectTypeName(inputOtherEnd.properties.get('type')),
                            object: inputOtherEnd,
                            port: (inputOtherEnd.properties.get('type') === 'cross') ? ((inputOtherEnd.properties.get('fiberPorts') || {})[inputFiber.cableId + '-' + inputFiber.fiberNumber] || null) : null
                        });
                        currentCableId = inputFiber.cableId;
                        currentFiberNumber = inputFiber.fiberNumber;
                        currentCable = inCable;
                        currentObject = inputOtherEnd;
                        afterSplitterInputBranch = true;
                        allowHostRevisitFromSplitter = !!isFiberHostType(inputOtherEnd.properties.get('type'));
                    }
                }
            } else {
                break;
            }
            continue;
        }

        if (objType === 'olt') {
            const portAssignments = nextObject.properties.get('portAssignments') || {};
            let foundPort = null;
            for (const portKey in portAssignments) {
                const pa = portAssignments[portKey];
                if (pa && String(pa.cableId) === String(currentCableId) &&
                    Number(pa.fiberNumber) === Number(currentFiberNumber)) {
                    foundPort = parseInt(portKey, 10);
                    break;
                }
            }
            var incomingFiberOlt = nextObject.properties.get('incomingFiber');
            var isIncomingFiber = !!(incomingFiberOlt &&
                String(incomingFiberOlt.cableId) === String(currentCableId) &&
                Number(incomingFiberOlt.fiberNumber) === Number(currentFiberNumber));
            if (foundPort !== null || isIncomingFiber) {
                path.push({
                    type: 'oltPortConnection',
                    cableId: currentCableId,
                    fiberNumber: currentFiberNumber,
                    oltName: nextObject.properties.get('name') || 'OLT',
                    portNumber: foundPort,
                    portLabel: foundPort !== null ? getOltPortLabel(nextObject, foundPort) : '',
                    incoming: isIncomingFiber,
                    olt: nextObject
                });
                break;
            }
            var oltFiberKey = String(currentCableId) + '-' + String(currentFiberNumber);
            if (!visitedFibers.has(oltFiberKey)) {
                visitedFibers.add(oltFiberKey);
                var oltNextFiber = findFiberConnection(currentCableId, currentFiberNumber, nextObject);
                if (oltNextFiber) {
                    var oltPeerCable = findCableById(oltNextFiber.cableId);
                    if (oltPeerCable) {
                        var oltFiberLabels = nextObject.properties.get('fiberLabels') || {};
                        path.push({
                            type: 'connection',
                            fromCableId: currentCableId,
                            fromFiberNumber: currentFiberNumber,
                            fromLabel: oltFiberLabels[currentCableId + '-' + currentFiberNumber] || '',
                            fromCableType: currentCable ? currentCable.properties.get('cableType') : null,
                            toCableId: oltNextFiber.cableId,
                            toFiberNumber: oltNextFiber.fiberNumber,
                            toLabel: oltFiberLabels[oltNextFiber.cableId + '-' + oltNextFiber.fiberNumber] || '',
                            toCableType: oltPeerCable.properties.get('cableType'),
                            sleeve: nextObject
                        });
                        var oltFar = getOtherEnd(oltPeerCable, nextObject, currentObject);
                        if (oltFar && getObjectUniqueId(oltFar) !== getObjectUniqueId(nextObject) &&
                            !visitedObjects.has(getObjectUniqueId(oltFar))) {
                            path.push({
                                type: 'cable',
                                cableId: oltNextFiber.cableId,
                                cableName: oltPeerCable.properties.get('cableName') ||
                                    getCableDescription(oltPeerCable.properties.get('cableType')),
                                fiberNumber: oltNextFiber.fiberNumber,
                                cable: oltPeerCable
                            });
                            path.push({
                                type: 'object',
                                objectType: oltFar.properties.get('type'),
                                objectName: oltFar.properties.get('name') ||
                                    getObjectTypeName(oltFar.properties.get('type')),
                                object: oltFar,
                                port: (oltFar.properties.get('type') === 'cross')
                                    ? ((oltFar.properties.get('fiberPorts') || {})[oltNextFiber.cableId + '-' + oltNextFiber.fiberNumber] || null)
                                    : null
                            });
                            currentCableId = oltNextFiber.cableId;
                            currentFiberNumber = oltNextFiber.fiberNumber;
                            currentCable = oltPeerCable;
                            previousObject = nextObject;
                            currentObject = oltFar;
                            afterSplitterInputBranch = true;
                            continue;
                        }
                        currentCableId = oltNextFiber.cableId;
                        currentFiberNumber = oltNextFiber.fiberNumber;
                        currentCable = oltPeerCable;
                        previousObject = currentObject;
                        currentObject = nextObject;
                        continue;
                    }
                }
            }
            break;
        }
        if (objType === 'onu') {
            break;
        }
        if (objType === 'mediaConverter') {
            break;
        }
        if (isFiberHostType(objType)) {
            var hostNodeTrace = tryHandleHostNodeConnectionTrace(path, nextObject, currentCableId, currentFiberNumber, currentCable, currentObject, traceOptions);
            if (hostNodeTrace) {
                if (hostNodeTrace.action === 'continue') {
                    previousObject = hostNodeTrace.previousObject;
                    currentObject = hostNodeTrace.currentObject;
                    continue;
                }
                break;
            }
            const fiberKey = `${currentCableId}-${currentFiberNumber}`;
            var fiberAlreadyVisited = visitedFibers.has(fiberKey);
            if (!fiberAlreadyVisited) visitedFibers.add(fiberKey);

            /* GPON: вход сплиттера важнее сварки/ухода — иначе ствол обрывается на кроссе */
            var spEnter = null;
            var scEnter = getHostAssignment(nextObject, 'splitterConnections', currentCableId, currentFiberNumber);
            if (scEnter && scEnter.splitterId) {
                spEnter = resolveSplitterObject(scEnter.splitterId);
            }
            if (!spEnter && typeof findSplitterOnHostFiber === 'function') {
                var spHitEnter = findSplitterOnHostFiber(
                    nextObject, currentCableId, currentFiberNumber,
                    traceOptions.targetOnuId || null
                );
                if (spHitEnter && spHitEnter.splitter) spEnter = spHitEnter.splitter;
            }
            if (spEnter) {
                /* Вход не сведён в схеме — для этой трассы считаем пришедшую жилу входом */
                var spInNow = spEnter.properties.get('inputFiber') ||
                    (typeof getSplitterRootInputFiber === 'function' ? getSplitterRootInputFiber(spEnter) : null);
                if (!spInNow || spInNow.cableId == null || spInNow.fiberNumber == null) {
                    try {
                        spEnter.properties.set('inputFiber', {
                            cableId: currentCableId,
                            fiberNumber: currentFiberNumber
                        });
                    } catch (eInf) { /* facade read-only */ }
                }
                path.push({
                    type: 'splitterConnection',
                    sleeve: nextObject,
                    splitter: spEnter,
                    cableId: currentCableId,
                    fiberNumber: currentFiberNumber
                });
                path.push({
                    type: 'object',
                    objectType: 'splitter',
                    objectName: spEnter.properties.get('name') || 'Сплиттер',
                    object: spEnter,
                    port: null
                });
                currentObject = spEnter;
                afterSplitterInputBranch = true;
                continue;
            }
            if (fiberAlreadyVisited) break;

            var nextFiber = findFiberConnection(currentCableId, currentFiberNumber, nextObject);
            if (!nextFiber) {
                /* Патч кросса раньше drop — иначе GPON-ствол обрывается на ONU хоста */
                if (objType === 'cross' && typeof applyCrossPortPatchTraceContinuation === 'function') {
                    var patchPreDrop = applyCrossPortPatchTraceContinuation(
                        path, nextObject, currentCableId, currentFiberNumber, currentCable, visitedPatchKeys
                    );
                    if (patchPreDrop) {
                        if (patchPreDrop.break) break;
                        currentCableId = patchPreDrop.currentCableId;
                        currentFiberNumber = patchPreDrop.currentFiberNumber;
                        currentObject = patchPreDrop.currentObject;
                        previousObject = patchPreDrop.previousObject;
                        currentCable = findCableById(currentCableId);
                        afterSplitterInputBranch = true;
                        continue;
                    }
                }
                if (tryAppendHostDropTerminals(path, nextObject, currentCableId, currentFiberNumber)) {
                    break;
                }
                if (traceOptions.traceTowardOnu && traceOptions.targetOnuId &&
                    typeof tryAppendOnuAtHostForTrace === 'function' &&
                    tryAppendOnuAtHostForTrace(path, nextObject, currentCableId, currentFiberNumber, traceOptions.targetOnuId)) {
                    break;
                }
                var oltConnAtSlot = getFiberOltAssignment(nextObject, currentCableId, currentFiberNumber);
                if (oltConnAtSlot && oltConnAtSlot.oltId && !traceOptions.traceTowardOnu &&
                    !oltConnAtSlot.inheritedFromNetwork && !oltConnAtSlot.physicalCableOnly) {
                    var oltObjFromConn = objects.find(function(o) {
                        return o.properties && o.properties.get('type') === 'olt' && o.properties.get('uniqueId') === oltConnAtSlot.oltId;
                    });
                    if (oltObjFromConn) {
                        var oltPortFromConn = null;
                        var oltIncoming = !!oltConnAtSlot.incoming;
                        if (!oltIncoming && oltConnAtSlot.portNumber != null) {
                            oltPortFromConn = oltConnAtSlot.portNumber;
                        } else if (!oltIncoming) {
                            var paFromConn = oltObjFromConn.properties.get('portAssignments') || {};
                            Object.keys(paFromConn).forEach(function(pk) {
                                var pa = paFromConn[pk];
                                if (pa && String(pa.cableId) === String(currentCableId) &&
                                    Number(pa.fiberNumber) === Number(currentFiberNumber)) {
                                    oltPortFromConn = parseInt(pk, 10);
                                }
                            });
                        }
                        path.push({
                            type: 'oltPortConnection',
                            cableId: currentCableId,
                            fiberNumber: currentFiberNumber,
                            oltName: oltObjFromConn.properties.get('name') || 'OLT',
                            portNumber: oltPortFromConn,
                            portLabel: oltPortFromConn != null ? getOltPortLabel(oltObjFromConn, oltPortFromConn) : '',
                            incoming: oltIncoming,
                            olt: oltObjFromConn
                        });
                        path.push({
                            type: 'object',
                            objectType: 'olt',
                            objectName: oltObjFromConn.properties.get('name') || 'OLT',
                            object: oltObjFromConn,
                            port: null
                        });
                        break;
                    }
                }
                var scEntry = getHostAssignment(nextObject, 'splitterConnections', currentCableId, currentFiberNumber);
                var spObjFromHost = null;
                if (scEntry && scEntry.splitterId) {
                    spObjFromHost = resolveSplitterObject(scEntry.splitterId);
                } else if (traceOptions.traceTowardOnu && typeof findSplitterOnHostFiber === 'function') {
                    var spAtHost = findSplitterOnHostFiber(
                        nextObject, currentCableId, currentFiberNumber, traceOptions.targetOnuId
                    );
                    if (spAtHost && spAtHost.splitter) spObjFromHost = spAtHost.splitter;
                }
                if (spObjFromHost) {
                    var spObj = spObjFromHost;
                    var cableToSplitter = findCableById(currentCableId);
                    var splitterEnd = cableToSplitter ? getOtherEnd(cableToSplitter, nextObject) : null;
                    var isPhysicalLink = splitterEnd && getObjectUniqueId(splitterEnd) === getObjectUniqueId(spObj);
                    if (cableToSplitter) {
                        if (isPhysicalLink) {
                            path.push({ type: 'cable', cableId: currentCableId, cableName: cableToSplitter.properties.get('cableName') || getCableDescription(cableToSplitter.properties.get('cableType')), fiberNumber: currentFiberNumber, cable: cableToSplitter });
                        } else {
                            path.push({ type: 'splitterConnection', sleeve: nextObject, splitter: spObj, cableId: currentCableId, fiberNumber: currentFiberNumber });
                        }
                    } else {
                        path.push({ type: 'splitterConnection', sleeve: nextObject, splitter: spObj, cableId: currentCableId, fiberNumber: currentFiberNumber });
                    }
                    path.push({ type: 'object', objectType: 'splitter', objectName: spObj.properties.get('name') || 'Сплиттер', object: spObj, port: null });
                    currentObject = spObj;
                    currentCableId = currentCableId;
                    currentFiberNumber = currentFiberNumber;
                    currentCable = cableToSplitter || currentCable;
                    afterSplitterInputBranch = true;
                    continue;
                }
                var spOutRev = findSplitterOutputAtHost(nextObject, currentCableId, currentFiberNumber);
                if (!spOutRev && objType === 'cross' && typeof findSplitterOutputAtHostByLogicalFiber === 'function') {
                    spOutRev = findSplitterOutputAtHostByLogicalFiber(nextObject, currentCableId, currentFiberNumber);
                }
                if (spOutRev && spOutRev.splitterObj &&
                    (traceOptions.fromSplitterOutputEgress ||
                        pathRecentlyEgressedSplitterOutput(path, spOutRev.splitterObj, currentCableId, currentFiberNumber))) {
                    spOutRev = null;
                }
                if (spOutRev && spOutRev.splitterObj) {
                    var spOutObj = spOutRev.splitterObj;
                    syncSplitterInputFromHost(spOutObj);
                    path.push({ type: 'splitterOutputToHost', splitter: spOutObj, host: nextObject, cableId: currentCableId, fiberNumber: currentFiberNumber });
                    path.push({ type: 'object', objectType: 'splitter', objectName: spOutObj.properties.get('name') || 'Сплиттер', object: spOutObj, port: null });
                    currentObject = spOutObj;
                    currentCableId = currentCableId;
                    currentFiberNumber = currentFiberNumber;
                    currentCable = findCableById(currentCableId) || currentCable;
                    afterSplitterInputBranch = true;
                    continue;
                }
                if (objType === 'cross' && typeof applyCrossPortPatchTraceContinuation === 'function') {
                    var crossPortHint = null;
                    if (typeof getCrossPortForFiber === 'function') {
                        crossPortHint = getCrossPortForFiber(nextObject, currentCableId, currentFiberNumber);
                    }
                    var patchCont = applyCrossPortPatchTraceContinuation(path, nextObject, currentCableId, currentFiberNumber, currentCable, visitedPatchKeys, crossPortHint);
                    if (patchCont) {
                        if (patchCont.break) break;
                        currentCableId = patchCont.currentCableId;
                        currentFiberNumber = patchCont.currentFiberNumber;
                        currentObject = patchCont.currentObject;
                        previousObject = patchCont.previousObject;
                        currentCable = findCableById(currentCableId);
                        afterSplitterInputBranch = true;
                        continue;
                    }
                }
                if (traceOptions.traceTowardOnu && traceOptions.targetOnuId &&
                    typeof findSplitterOnHostFiber === 'function' && typeof appendSplitterOnuStepsToPath === 'function') {
                    var spAtEnd = findSplitterOnHostFiber(
                        nextObject, currentCableId, currentFiberNumber, traceOptions.targetOnuId
                    );
                    if (spAtEnd && spAtEnd.splitter) {
                        var onuSteps = appendSplitterOnuStepsToPath([], spAtEnd.splitter, traceOptions.targetOnuId, nextObject);
                        onuSteps.forEach(function(step) { path.push(step); });
                        break;
                    }
                }
                var routeThroughHost = typeof tryAdvanceTraceAlongCableRoute === 'function'
                    ? tryAdvanceTraceAlongCableRoute(path, nextObject, currentObject, currentCable, currentCableId, currentFiberNumber)
                    : null;
                if (routeThroughHost) {
                    previousObject = routeThroughHost.previousObject;
                    currentObject = routeThroughHost.currentObject;
                    afterSplitterInputBranch = true;
                    continue;
                }
                if (currentCable && (traceOptions.fromSplitterOutputEgress ||
                        pathRecentlyEgressedSplitterOutput(path, null, currentCableId, currentFiberNumber))) {
                    var remoteAfterOut = getOtherEnd(currentCable, nextObject, previousObject);
                    if (remoteAfterOut && getObjectUniqueId(remoteAfterOut) !== getObjectUniqueId(nextObject) &&
                        !(previousObject && isTraceHopBackToPrevious(remoteAfterOut, previousObject))) {
                        path.push({
                            type: 'cable',
                            cableId: currentCableId,
                            cableName: currentCable.properties.get('cableName') || getCableDescription(currentCable.properties.get('cableType')),
                            fiberNumber: currentFiberNumber,
                            cable: currentCable
                        });
                        path.push({
                            type: 'object',
                            objectType: remoteAfterOut.properties.get('type'),
                            objectName: remoteAfterOut.properties.get('name') || getObjectTypeName(remoteAfterOut.properties.get('type')),
                            object: remoteAfterOut,
                            port: (remoteAfterOut.properties.get('type') === 'cross')
                                ? ((remoteAfterOut.properties.get('fiberPorts') || {})[currentCableId + '-' + currentFiberNumber] || null)
                                : null
                        });
                        previousObject = nextObject;
                        currentObject = remoteAfterOut;
                        afterSplitterInputBranch = true;
                        if (traceOptions.fromSplitterOutputEgress) {
                            traceOptions = mergeTraceOptions(traceOptions, { fromSplitterOutputEgress: false });
                        }
                        continue;
                    }
                }
                if (objType === 'cross' && typeof findGponCrossPanelOutbound === 'function') {
                    var panelArrOuts = findGponCrossPanelOutbound(
                        nextObject, currentCableId, currentFiberNumber
                    ) || [];
                    for (var pai = 0; pai < panelArrOuts.length; pai++) {
                        var arrOut = panelArrOuts[pai];
                        if (!arrOut || arrOut.score < 25) continue;
                        var arrKey = String(arrOut.cableId) + '-' + Number(arrOut.fiberNumber);
                        if (visitedFibers.has(arrKey)) continue;
                        var arrCab = findCableById(arrOut.cableId);
                        if (!arrCab) continue;
                        /* Не уходить обратно на уже пройденный конец, если нет бонуса сплиттера */
                        var arrFar = typeof getOtherEndOfCable === 'function'
                            ? getOtherEndOfCable(arrCab, nextObject)
                            : null;
                        if (arrFar && visitedObjects.has(getObjectUniqueId(arrFar)) && arrOut.score < 100) {
                            continue;
                        }
                        if (egressAfterHostFiberHop(
                            nextObject, currentCableId, currentFiberNumber,
                            arrCab, arrOut.cableId, arrOut.fiberNumber,
                            { gponPanelHop: arrOut.via || true }
                        )) {
                            break;
                        }
                    }
                    if (pai < panelArrOuts.length) continue;
                }
                break;
            }

            const nextCable = findCableById(nextFiber.cableId);
            if (!nextCable) break;
            if (egressAfterHostFiberHop(
                nextObject, currentCableId, currentFiberNumber,
                nextCable, nextFiber.cableId, nextFiber.fiberNumber
            )) {
                continue;
            }
            break;

                    } else if (objType === 'support' || objType === 'attachment' || objType === 'manhole') {
            var wpMatch = getTraceRouteMatchFn();
            var cameFromWp = currentObject;
            if (!cameFromWp || wpMatch(cameFromWp, nextObject)) {
                cameFromWp = previousObject;
            }
            var nextPt = typeof resolveNextPointThroughWaypoint === 'function'
                ? resolveNextPointThroughWaypoint(currentCable, nextObject, cameFromWp)
                : null;
            if (nextPt && nextPt.properties) {
                path.push({
                    type: 'object',
                    objectType: nextPt.properties.get('type'),
                    objectName: nextPt.properties.get('name') || getObjectTypeName(nextPt.properties.get('type')),
                    object: nextPt,
                    port: (nextPt.properties.get('type') === 'cross') ? ((nextPt.properties.get('fiberPorts') || {})[currentCableId + '-' + currentFiberNumber] || null) : null
                });
                previousObject = nextObject;
                currentObject = nextPt;
                afterSplitterInputBranch = true;
                continue;
            }
            var nextCableViaWp = findNextCableThroughSupport(nextObject, currentCable);
            if (nextCableViaWp) {
                var afterHop = getOtherEnd(nextCableViaWp, nextObject, cameFromWp || previousObject);
                var afterHopId = afterHop ? getObjectUniqueId(afterHop) : null;
                if (afterHop && afterHopId && !visitedObjects.has(afterHopId)) {
                    var hopCableId = nextCableViaWp.properties.get('uniqueId');
                    var hopCableName = nextCableViaWp.properties.get('cableName') || getCableDescription(nextCableViaWp.properties.get('cableType'));
                    path.push({
                        type: 'cable',
                        cableId: hopCableId,
                        cableName: hopCableName,
                        fiberNumber: currentFiberNumber,
                        cable: nextCableViaWp
                    });
                    path.push({
                        type: 'object',
                        objectType: afterHop.properties.get('type'),
                        objectName: afterHop.properties.get('name') || getObjectTypeName(afterHop.properties.get('type')),
                        object: afterHop,
                        port: (afterHop.properties.get('type') === 'cross') ? ((afterHop.properties.get('fiberPorts') || {})[hopCableId + '-' + currentFiberNumber] || null) : null
                    });
                    currentCable = nextCableViaWp;
                    currentCableId = hopCableId;
                    previousObject = nextObject;
                    currentObject = afterHop;
                    afterSplitterInputBranch = true;
                    continue;
                }
            }
            break;
        } else {

                        break;
        }
    }

    return { path, error: null };
}

function isNodeOnlyLocalTerminalPath(path) {
    if (!path || path.length < 2) return false;
    var hasNodeConn = false;
    for (var i = 1; i < path.length; i++) {
        var it = path[i];
        if (!it) continue;
        var t = it.type;
        if (t === 'nodeConnection') {
            hasNodeConn = true;
            continue;
        }
        if (t === 'object' && it.objectType === 'node') continue;
        if (t === 'connection') continue;
        return false;
    }
    return hasNodeConn;
}

function extractNodeFromLocalTerminalPath(path) {
    if (!path) return null;
    for (var i = 0; i < path.length; i++) {
        if (path[i] && path[i].type === 'nodeConnection' && path[i].node) {
            return { node: path[i].node, conn: path[i] };
        }
    }
    return null;
}

function pathLeavesHostBeyondLocal(path, hostObj) {
    if (!path || path.length < 2 || !hostObj) return false;
    for (var i = 1; i < path.length; i++) {
        var it = path[i];
        if (!it) continue;
        if (it.type === 'cable' || it.type === 'waypoint' || it.type === 'connection') return true;
        if (it.type === 'object' && it.object && it.object !== hostObj) {
            if (it.objectType === 'node' || it.objectType === 'onu' || it.objectType === 'mediaConverter' ||
                it.objectType === 'radioBridge') continue;
            return true;
        }
    }
    return false;
}

function foldLocalNodeIntoCablePaths(paths, startObject, cableId, fiberNumber, localTerminalPath) {
    if (!paths || !paths.length || !localTerminalPath) return false;
    if (!isNodeOnlyLocalTerminalPath(localTerminalPath)) return false;
    var info = extractNodeFromLocalTerminalPath(localTerminalPath);
    if (!info || !info.node) return false;
    var prependFn = (typeof window !== 'undefined' && window.FiberTrace && FiberTrace.prependNodePrefixToPath)
        ? FiberTrace.prependNodePrefixToPath
        : null;
    if (!prependFn) return false;
    var folded = false;
    for (var i = 0; i < paths.length; i++) {
        var p = paths[i];
        if (!p || p.length < 2) continue;
        if (p === localTerminalPath) continue;
        if (!p[0]) continue;
        if (p[0].objectType === 'node') continue;
        var startsAtHost = p[0].object === startObject ||
            (p[0].type === 'object' && p[0].object === startObject);
        if (!startsAtHost) continue;
        if (!pathLeavesHostBeyondLocal(p, startObject)) continue;
        paths[i] = prependFn(p, info.node, startObject, cableId, fiberNumber, info.conn);
        folded = true;
    }
    return folded;
}

function traceAllFiberPathsFromObject(startObject, startCableId, startFiberNumber, traceOptions) {
    traceOptions = traceOptions || {};
    const first = traceFiberPathFromObject(startObject, startCableId, startFiberNumber, traceOptions);
    if (first.error) return { paths: [], error: first.error };
    var paths = [ first.path ];
    var startType = startObject.properties ? startObject.properties.get('type') : '';
    var deferredLocalTerminalPath = null;
    if (isFiberHostType(startType)) {
        var localTerminalPath = buildHostLocalTerminalPath(startObject, startCableId, startFiberNumber);
        if (localTerminalPath && localTerminalPath.length > 1) {
            deferredLocalTerminalPath = localTerminalPath;
        }
        if (isCrossLikeHostType(startType) && typeof applyCrossPortPatchTraceContinuation === 'function') {
            var startPortForPatch = (typeof getCrossPortForFiber === 'function')
                ? getCrossPortForFiber(startObject, startCableId, startFiberNumber)
                : null;
            if (startPortForPatch != null) {
                var patchSeedPath = [{
                    type: 'start',
                    objectType: startType,
                    objectName: startObject.properties.get('name') || getObjectTypeName(startType),
                    object: startObject,
                    port: startPortForPatch
                }];
                var patchVisitedSeed = new Set();
                var startCableForPatch = objects.find(function(c) {
                    return c.properties && c.properties.get('type') === 'cable' &&
                        c.properties.get('uniqueId') === startCableId;
                });
                var patchContSeed = applyCrossPortPatchTraceContinuation(
                    patchSeedPath, startObject, startCableId, startFiberNumber,
                    startCableForPatch, patchVisitedSeed, startPortForPatch
                );
                if (patchContSeed) {
                    if (patchContSeed.break) {
                        if (patchSeedPath.length > 1) paths.push(patchSeedPath);
                    } else {
                        var mateLocal = buildHostLocalTerminalPath(
                            patchContSeed.currentObject,
                            patchContSeed.currentCableId,
                            patchContSeed.currentFiberNumber
                        );
                        if (mateLocal && mateLocal.length > 1) {
                            paths.push(patchSeedPath.concat(mateLocal.slice(1)));
                        }
                        var subPatch = traceFiberPathFromObject(
                            patchContSeed.currentObject,
                            patchContSeed.currentCableId,
                            patchContSeed.currentFiberNumber,
                            traceOptions
                        );
                        if (!subPatch.error && subPatch.path.length > 1) {
                            paths.push(patchSeedPath.concat(subPatch.path.slice(1)));
                        } else if (patchSeedPath.length > 1 && !(mateLocal && mateLocal.length > 1)) {
                            paths.push(patchSeedPath);
                        }
                    }
                }
            }
        }
        var startCable = objects.find(function(c) {
            return c.properties && c.properties.get('type') === 'cable' && c.properties.get('uniqueId') === startCableId;
        });
        if (startCable) {
            var routePos = getCableRoutePosition(startCable, startObject);
            if (routePos && routePos.forward && routePos.backward) {
                var reversePath = traceFiberPathFromObject(startObject, startCableId, startFiberNumber, mergeTraceOptions(traceOptions, {
                    initialPreviousObject: routePos.forward
                }));
                if (!reversePath.error && reversePath.path.length > 0) {
                    paths.push(reversePath.path);
                }
            }
        }
        var conns = startObject.properties.get('fiberConnections') || [];
        var startFn = Number(startFiberNumber);
        var splicePeers = [];
        if (typeof getSplicedFiberGroup === 'function') {
            var grp0 = getSplicedFiberGroup(startObject, startCableId, startFiberNumber) || [];
            grp0.forEach(function(g) {
                if (!g || !g.cableId) return;
                if (String(g.cableId) === String(startCableId) && Number(g.fiberNumber) === startFn) return;
                splicePeers.push({ cableId: g.cableId, fiberNumber: Number(g.fiberNumber) });
            });
        } else {
            for (var ci = 0; ci < conns.length; ci++) {
                var c = conns[ci];
                if (!c || !c.from || !c.to) continue;
                var otherCable = null, otherFiber = null;
                if (String(c.from.cableId) === String(startCableId) && Number(c.from.fiberNumber) === startFn) {
                    otherCable = c.to.cableId;
                    otherFiber = Number(c.to.fiberNumber);
                } else if (String(c.to.cableId) === String(startCableId) && Number(c.to.fiberNumber) === startFn) {
                    otherCable = c.from.cableId;
                    otherFiber = Number(c.from.fiberNumber);
                }
                if (otherCable != null && otherFiber != null && isFinite(otherFiber)) {
                    splicePeers.push({ cableId: otherCable, fiberNumber: otherFiber });
                }
            }
        }
        var seenPeer = {};
        for (var spi = 0; spi < splicePeers.length; spi++) {
            var peer = splicePeers[spi];
            var peerKey = String(peer.cableId) + '-' + peer.fiberNumber;
            if (seenPeer[peerKey]) continue;
            seenPeer[peerKey] = true;
            var alt = traceFiberPathFromObject(startObject, peer.cableId, peer.fiberNumber, traceOptions);
            if (!alt.error && alt.path.length > 0) paths.push(alt.path);
            var altCable = objects.find(function(cab) {
                return cab.properties && cab.properties.get('type') === 'cable' &&
                    String(cab.properties.get('uniqueId')) === String(peer.cableId);
            });
            if (altCable) {
                var altPos = getCableRoutePosition(altCable, startObject);
                if (altPos && altPos.forward && altPos.backward) {
                    var altRev = traceFiberPathFromObject(startObject, peer.cableId, peer.fiberNumber, mergeTraceOptions(traceOptions, {
                        initialPreviousObject: altPos.forward
                    }));
                    if (!altRev.error && altRev.path.length > 0) paths.push(altRev.path);
                }
            }
        }
        if (deferredLocalTerminalPath) {
            var foldedNode = foldLocalNodeIntoCablePaths(
                paths, startObject, startCableId, startFiberNumber, deferredLocalTerminalPath
            );
            if (!foldedNode) {
                var hasCableBranch = false;
                for (var hci = 0; hci < paths.length; hci++) {
                    if (pathLeavesHostBeyondLocal(paths[hci], startObject)) {
                        hasCableBranch = true;
                        break;
                    }
                }
                if (!hasCableBranch || !isNodeOnlyLocalTerminalPath(deferredLocalTerminalPath)) {
                    paths.unshift(deferredLocalTerminalPath);
                }
            }
        }
    }
    const maxExpand = 120;
    const maxSplitterDepth = 8;
    var expandedKeys = new Set();
    function expandKey(prefix, sp) { return (prefix.length ? prefix.length + '-' : '') + getObjectUniqueId(sp); }
    function countSplittersInPath(pathSlice) {
        var n = 0;
        for (var si = 0; si < (pathSlice || []).length; si++) {
            if (pathSlice[si] && pathSlice[si].type === 'object' && pathSlice[si].objectType === 'splitter') n++;
        }
        return n;
    }
    var anyExpanded = true;
    while (anyExpanded) {
        anyExpanded = false;
        for (var pi = 0; pi < paths.length && paths.length < maxExpand; pi++) {
            var path = paths[pi];
            var splitterIdx = -1;
            var splitterObj = null;
            for (var i = path.length - 1; i >= 0; i--) {
                if (path[i].type === 'object' && path[i].objectType === 'splitter') {
                    splitterIdx = i;
                    splitterObj = path[i].object;
                    break;
                }
            }
            if (splitterIdx < 0 || !splitterObj) continue;
            var prefix = path.slice(0, splitterIdx + 1);
            if (countSplittersInPath(prefix) > maxSplitterDepth) continue;
            var key = expandKey(prefix, splitterObj);
            if (expandedKeys.has(key)) continue;
            expandedKeys.add(key);
            if (typeof syncSplitterInputFromHost === 'function') syncSplitterInputFromHost(splitterObj);
            var inputFiber = splitterObj.properties.get('inputFiber') ||
                (typeof getSplitterRootInputFiber === 'function' ? getSplitterRootInputFiber(splitterObj) : null);
            var outputConnections = splitterObj.properties.get('outputConnections') || [];
            if (!inputFiber) continue;
            var hasCableOutputs = outputConnections.some(function(o) { return o && o.cableId; });
            if (hasCableOutputs) {
                for (var oi = 0; oi < outputConnections.length; oi++) {
                    var out = outputConnections[oi];
                    if (!out || !out.cableId) continue;
                    var outCable = objects.find(function(c) { return c.properties && c.properties.get('type') === 'cable' && c.properties.get('uniqueId') === out.cableId; });
                    if (!outCable) continue;
                    var outPeer = resolveSplitterOutputPeer(splitterObj, out);
                    if (!outPeer) continue;
                    var otherEnd = outPeer.host;
                    var sub = traceFiberPathFromObject(otherEnd, out.cableId, out.fiberNumber, mergeTraceOptions(traceOptions, {
                        fromSplitterOutputEgress: true
                    }));
                    if (sub.error || !sub.path.length) {
                        if (outPeer.remoteHost && getObjectUniqueId(outPeer.remoteHost) !== getObjectUniqueId(otherEnd)) {
                            sub = traceFiberPathFromObject(outPeer.remoteHost, out.cableId, out.fiberNumber, mergeTraceOptions(traceOptions, {
                                fromSplitterOutputEgress: true,
                                initialPreviousObject: otherEnd
                            }));
                        }
                    }
                    if (sub.error || !sub.path.length) continue;
                    var outTag = {
                        type: 'splitterOutputToHost',
                        splitter: splitterObj,
                        host: otherEnd,
                        cableId: out.cableId,
                        fiberNumber: out.fiberNumber,
                        outputIndex: oi
                    };
                    paths.push(prefix.concat([outTag], sub.path.slice(1)));
                    anyExpanded = true;
                }
            }
            for (var oi2 = 0; oi2 < outputConnections.length; oi2++) {
                var out2 = outputConnections[oi2];
                if (!out2) continue;
                if (out2.onuId) {
                    var onuObj = objects.find(function(o) { return o.properties && o.properties.get('type') === 'onu' && getObjectUniqueId(o) === out2.onuId; });
                    if (onuObj) {
                        var onuSuffix = typeof buildSplitterOutputToOnuPathSteps === 'function'
                            ? buildSplitterOutputToOnuPathSteps(splitterObj, onuObj, out2)
                            : [
                                { type: 'splitterOutputToOnu', splitter: splitterObj, onuObj: onuObj, onuName: onuObj.properties.get('name') || 'ONU', outputIndex: oi2 },
                                { type: 'object', objectType: 'onu', objectName: onuObj.properties.get('name') || 'ONU', object: onuObj, port: null }
                            ];
                        if (onuSuffix && onuSuffix.length) {
                            paths.push(prefix.concat(onuSuffix));
                            anyExpanded = true;
                        }
                    }
                } else if (out2.nodeId) {
                    var nodeSuffix = buildSplitterOutputToNodePathSteps(splitterObj, out2);
                    if (nodeSuffix) {
                        paths.push(prefix.concat(nodeSuffix));
                        anyExpanded = true;
                    }
                } else if (out2.mediaConverterId) {
                    var mcSuffix = buildSplitterOutputToMediaConverterPathSteps(splitterObj, out2);
                    if (mcSuffix) {
                        paths.push(prefix.concat(mcSuffix));
                        anyExpanded = true;
                    }
                } else if (out2.crossPort != null) {
                    var crossHostOut = splitterObj._host;
                    if (!crossHostOut && out2.hostId) {
                        crossHostOut = objects.find(function(o) {
                            return o.properties && getObjectUniqueId(o) === out2.hostId && isCrossLikeHostType(o.properties.get('type'));
                        }) || null;
                    }
                    if (crossHostOut) {
                        var crossPortSteps = typeof buildSplitterOutputToCrossPortPathSteps === 'function'
                            ? buildSplitterOutputToCrossPortPathSteps(splitterObj, crossHostOut, out2, oi2)
                            : null;
                        if (crossPortSteps && crossPortSteps.length) {
                            var branchWithDrop = prefix.concat(crossPortSteps);
                            var reachesOnu = branchWithDrop.some(function(s) {
                                return (s.type === 'object' && s.objectType === 'onu') || s.type === 'onuConnection';
                            });
                            if (reachesOnu) {
                                paths.push(branchWithDrop);
                                anyExpanded = true;
                            } else {
                                var patchVisited = new Set();
                                var feederForPatch = null;
                                if (typeof syncSplitterInputFromHost === 'function') syncSplitterInputFromHost(splitterObj);
                                feederForPatch = splitterObj.properties.get('inputFiber') ||
                                    (typeof getSplitterRootInputFiber === 'function' ? getSplitterRootInputFiber(splitterObj) : null);
                                var logCableId = feederForPatch ? feederForPatch.cableId : null;
                                var logFiber = feederForPatch ? feederForPatch.fiberNumber : null;
                                var outCableForPatch = logCableId ? objects.find(function(c) {
                                    return c.properties && c.properties.get('type') === 'cable' &&
                                        c.properties.get('uniqueId') === logCableId;
                                }) : null;
                                var patchContOut = (logCableId != null && typeof applyCrossPortPatchTraceContinuation === 'function')
                                    ? applyCrossPortPatchTraceContinuation(branchWithDrop, crossHostOut, logCableId, logFiber, outCableForPatch, patchVisited, parseInt(out2.crossPort, 10))
                                    : null;
                                if (patchContOut && !patchContOut.break) {
                                    var subCross = traceFiberPathFromObject(
                                        patchContOut.currentObject,
                                        patchContOut.currentCableId,
                                        patchContOut.currentFiberNumber,
                                        { traceTowardOnu: true }
                                    );
                                    if (!subCross.error && subCross.path.length > 1) {
                                        paths.push(branchWithDrop.concat(subCross.path.slice(1)));
                                    } else {
                                        paths.push(branchWithDrop);
                                    }
                                } else {
                                    paths.push(branchWithDrop);
                                }
                                anyExpanded = true;
                            }
                        }
                    }
                } else if (out2.splitterId) {
                    /* Каскад: только звено к дочернему сплиттеру — его OUT раскроет while-цикл */
                    var targetSplitter = resolveSplitterObject(out2.splitterId);
                    if (targetSplitter && countSplittersInPath(prefix) < maxSplitterDepth) {
                        var midSuffix = [
                            {
                                type: 'splitterOutputToSplitter',
                                fromSplitter: splitterObj,
                                toSplitter: targetSplitter,
                                outputIndex: oi2
                            },
                            {
                                type: 'object',
                                objectType: 'splitter',
                                objectName: targetSplitter.properties.get('name') || 'Сплиттер',
                                object: targetSplitter,
                                port: null
                            }
                        ];
                        paths.push(prefix.concat(midSuffix));
                        anyExpanded = true;
                    }
                }
            }
        }
    }
    if (window.FiberTrace && FiberTrace.dedupePaths) {
        paths = FiberTrace.dedupePaths(paths);
    }
    return { paths: paths, error: null };
}

function isFiberConnectedToOlt(sleeveObj, cableId, fiberNumber) {
    return isFiberReachableToOlt(sleeveObj, cableId, fiberNumber);
}

function traceFiberPath(startCableId, startFiberNumber) {
    const path = [];
    const visitedFibers = new Set();
    const visitedObjects = new Set();
    const visitedPatchKeys = new Set();

    function findFiberConnection(cableId, fiberNumber, sleeveObj) {
        if (typeof getSplicedFiberGroup === 'function') {
            const group = getSplicedFiberGroup(sleeveObj, cableId, fiberNumber);
            const fn = Number(fiberNumber);
            for (let i = 0; i < group.length; i++) {
                const g = group[i];
                if (String(g.cableId) !== String(cableId) || Number(g.fiberNumber) !== fn) {
                    return { cableId: g.cableId, fiberNumber: Number(g.fiberNumber) };
                }
            }
            return null;
        }
        const connections = sleeveObj.properties.get('fiberConnections') || [];
        const fn2 = Number(fiberNumber);
        for (const conn of connections) {
            if (!conn || !conn.from || !conn.to) continue;
            if (String(conn.from.cableId) === String(cableId) && Number(conn.from.fiberNumber) === fn2) {
                return { cableId: conn.to.cableId, fiberNumber: Number(conn.to.fiberNumber) };
            }
            if (String(conn.to.cableId) === String(cableId) && Number(conn.to.fiberNumber) === fn2) {
                return { cableId: conn.from.cableId, fiberNumber: Number(conn.from.fiberNumber) };
            }
        }
        return null;
    }

    function findCableById(cableId) {
        return objects.find(obj => 
            obj.properties && 
            obj.properties.get('type') === 'cable' &&
            obj.properties.get('uniqueId') === cableId
        );
    }

    function getOtherEnd(cable, currentObj, previousObj) {
        return resolveTraceOtherEnd(cable, currentObj, previousObj, {
            fiberKey: currentCableId + '-' + currentFiberNumber
        });
    }

    const startCable = findCableById(startCableId);
    if (!startCable) return { path: [], error: 'Кабель не найден' };

    let currentCableId = startCableId;
    let currentFiberNumber = startFiberNumber;
    let currentCable = startCable;
    let previousObject = null;

    var traceStartOpts = { fiberKey: startCableId + '-' + startFiberNumber };
    const fromObjRaw = currentCable.properties.get('from');
    const toObjRaw = currentCable.properties.get('to');
    const fromObj = (typeof resolveTraceRouteObject === 'function'
        ? (resolveTraceRouteObject(fromObjRaw, currentCable, traceStartOpts) || fromObjRaw)
        : fromObjRaw);
    let currentObject = (typeof resolveTraceRouteObject === 'function'
        ? (resolveTraceRouteObject(toObjRaw, currentCable, traceStartOpts) || toObjRaw)
        : toObjRaw);
    const cableName = currentCable.properties.get('cableName') || getCableDescription(currentCable.properties.get('cableType'));

        const fromObjType = fromObj.properties.get('type');
    const fromPort = (fromObjType === 'cross') ? ((fromObj.properties.get('fiberPorts') || {})[`${startCableId}-${startFiberNumber}`] || null) : null;
    path.push({
        type: 'start',
        objectType: fromObjType,
        objectName: fromObj.properties.get('name') || getObjectTypeName(fromObjType),
        object: fromObj,
        port: fromPort
    });

        path.push({
        type: 'cable',
        cableId: currentCableId,
        cableName: cableName,
        fiberNumber: currentFiberNumber,
        cable: currentCable
    });

    const maxIterations = 100;
    let iterations = 0;

        while (iterations < maxIterations) {
        iterations++;

                if (!currentObject) break;

                const currentObjectId = getObjectUniqueId(currentObject);

        if (visitedObjects.has(currentObjectId)) break;
        visitedObjects.add(currentObjectId);

                const objTypeRaw = currentObject.properties.get('type');
        var objType = objTypeRaw;
        if (objType === 'cabinet' && typeof resolveTraceRouteObject === 'function') {
            var resolvedLegacyHost = resolveTraceRouteObject(currentObject, currentCable, {
                fiberKey: currentCableId + '-' + currentFiberNumber
            });
            if (!resolvedLegacyHost && typeof findCabinetMemberOnCable === 'function') {
                resolvedLegacyHost = findCabinetMemberOnCable(currentObject, currentCable, {
                    fiberKey: currentCableId + '-' + currentFiberNumber
                });
            }
            if (!resolvedLegacyHost) break;
            currentObject = resolvedLegacyHost;
            objType = resolvedLegacyHost.properties.get('type');
        }
        const objName = currentObject.properties.get('name') || getObjectTypeName(objType);
        const objPort = (objType === 'cross') ? ((currentObject.properties.get('fiberPorts') || {})[`${currentCableId}-${currentFiberNumber}`] || null) : null;

                path.push({
            type: 'object',
            objectType: objType,
            objectName: objName,
            object: currentObject,
            port: objPort
        });

        if (isFiberHostType(objType)) {
            if (tryAppendHostDropTerminals(path, currentObject, currentCableId, currentFiberNumber)) {
                break;
            }
            var hostNodeTraceLegacy = tryHandleHostNodeConnectionTrace(
                path, currentObject, currentCableId, currentFiberNumber, currentCable, previousObject, null
            );
            if (hostNodeTraceLegacy) {
                if (hostNodeTraceLegacy.action === 'continue') {
                    previousObject = hostNodeTraceLegacy.previousObject;
                    currentObject = hostNodeTraceLegacy.currentObject;
                    continue;
                }
                break;
            }
            const fiberKey = `${currentCableId}-${currentFiberNumber}`;
            if (visitedFibers.has(fiberKey)) break;
            visitedFibers.add(fiberKey);

            const nextFiber = findFiberConnection(currentCableId, currentFiberNumber, currentObject);

                        if (!nextFiber) {
                var scEntryLegacy = getHostAssignment(currentObject, 'splitterConnections', currentCableId, currentFiberNumber);
                if (scEntryLegacy && scEntryLegacy.splitterId) {
                    var spObjLegacy = typeof resolveSplitterObject === 'function'
                        ? resolveSplitterObject(scEntryLegacy.splitterId)
                        : null;
                    if (spObjLegacy) {
                        if (typeof syncSplitterInputFromHost === 'function') syncSplitterInputFromHost(spObjLegacy);
                        path.push({
                            type: 'splitterConnection',
                            sleeve: currentObject,
                            splitter: spObjLegacy,
                            cableId: currentCableId,
                            fiberNumber: currentFiberNumber
                        });
                        path.push({
                            type: 'object',
                            objectType: 'splitter',
                            objectName: spObjLegacy.properties.get('name') || 'Сплиттер',
                            object: spObjLegacy,
                            port: null
                        });
                        break;
                    }
                }
                var oltConnLegacy = getFiberOltAssignment(currentObject, currentCableId, currentFiberNumber);
                if (oltConnLegacy && oltConnLegacy.oltId &&
                    !oltConnLegacy.inheritedFromNetwork && !oltConnLegacy.physicalCableOnly) {
                    var oltLegacy = objects.find(function(o) {
                        return o.properties && o.properties.get('type') === 'olt' && o.properties.get('uniqueId') === oltConnLegacy.oltId;
                    });
                    if (oltLegacy) {
                        var oltPortLegacy = null;
                        var oltIncomingLegacy = !!oltConnLegacy.incoming;
                        if (!oltIncomingLegacy && oltConnLegacy.portNumber != null) {
                            oltPortLegacy = oltConnLegacy.portNumber;
                        } else if (!oltIncomingLegacy) {
                            var paLegacy = oltLegacy.properties.get('portAssignments') || {};
                            Object.keys(paLegacy).forEach(function(pk) {
                                var pa = paLegacy[pk];
                                if (pa && String(pa.cableId) === String(currentCableId) &&
                                    Number(pa.fiberNumber) === Number(currentFiberNumber)) {
                                    oltPortLegacy = parseInt(pk, 10);
                                }
                            });
                        }
                        path.push({
                            type: 'oltPortConnection',
                            cableId: currentCableId,
                            fiberNumber: currentFiberNumber,
                            oltName: oltLegacy.properties.get('name') || 'OLT',
                            portNumber: oltPortLegacy,
                            portLabel: oltPortLegacy != null ? getOltPortLabel(oltLegacy, oltPortLegacy) : '',
                            incoming: oltIncomingLegacy,
                            olt: oltLegacy
                        });
                        path.push({
                            type: 'object',
                            objectType: 'olt',
                            objectName: oltLegacy.properties.get('name') || 'OLT',
                            object: oltLegacy,
                            port: null
                        });
                        break;
                    }
                }
                if (currentObject.properties.get('type') === 'cross' && typeof applyCrossPortPatchTraceContinuation === 'function') {
                    var patchContLegacy = applyCrossPortPatchTraceContinuation(path, currentObject, currentCableId, currentFiberNumber, currentCable, visitedPatchKeys);
                    if (patchContLegacy) {
                        if (patchContLegacy.break) break;
                        currentCableId = patchContLegacy.currentCableId;
                        currentFiberNumber = patchContLegacy.currentFiberNumber;
                        currentCable = findCableById(currentCableId);
                        previousObject = patchContLegacy.previousObject;
                        currentObject = patchContLegacy.currentObject;
                        continue;
                    }
                }
                break;
            }

            const nextCable = findCableById(nextFiber.cableId);
            if (!nextCable) break;

            const fiberLabels = currentObject.properties.get('fiberLabels') || {};
            const fromLabel = fiberLabels[`${currentCableId}-${currentFiberNumber}`] || '';
            const toLabel = fiberLabels[`${nextFiber.cableId}-${nextFiber.fiberNumber}`] || '';

            const fromCableType = currentCable ? currentCable.properties.get('cableType') : null;
            const toCableType = nextCable ? nextCable.properties.get('cableType') : null;

                        path.push({
                type: 'connection',
                fromCableId: currentCableId,
                fromFiberNumber: currentFiberNumber,
                fromLabel: fromLabel,
                fromCableType: fromCableType,
                toCableId: nextFiber.cableId,
                toFiberNumber: nextFiber.fiberNumber,
                toLabel: toLabel,
                toCableType: toCableType,
                sleeve: currentObject
            });

            currentCableId = nextFiber.cableId;
            currentFiberNumber = nextFiber.fiberNumber;
            currentCable = nextCable;

            const nextCableName = nextCable.properties.get('cableName') || getCableDescription(nextCable.properties.get('cableType'));
            path.push({
                type: 'cable',
                cableId: currentCableId,
                cableName: nextCableName,
                fiberNumber: currentFiberNumber,
                cable: nextCable
            });

            const nextObject = getOtherEnd(nextCable, currentObject, previousObject);

                        if (!nextObject) {

                                break;
            }

                        previousObject = currentObject;
            currentObject = nextObject;
        } else if (objType === 'support' || objType === 'attachment' || objType === 'manhole') {
            var nextPtLegacy = typeof resolveNextPointThroughWaypoint === 'function'
                ? resolveNextPointThroughWaypoint(currentCable, currentObject, previousObject)
                : null;
            if (nextPtLegacy) {
                var nextPtLegacyId = getObjectUniqueId(nextPtLegacy);
                if (nextPtLegacyId && visitedObjects.has(nextPtLegacyId)) break;
                path.push({
                    type: 'cable',
                    cableId: currentCableId,
                    cableName: currentCable.properties.get('cableName') || getCableDescription(currentCable.properties.get('cableType')),
                    fiberNumber: currentFiberNumber,
                    cable: currentCable
                });
                path.push({
                    type: 'object',
                    objectType: nextPtLegacy.properties.get('type'),
                    objectName: nextPtLegacy.properties.get('name') || getObjectTypeName(nextPtLegacy.properties.get('type')),
                    object: nextPtLegacy,
                    port: null
                });
                previousObject = currentObject;
                currentObject = nextPtLegacy;
                continue;
            }

            const nextCableForSupport = findNextCableThroughSupport(currentObject, currentCable);

                        if (!nextCableForSupport) {

                                break;
            }

            const nextObjectAfterSupport = getOtherEnd(nextCableForSupport, currentObject, previousObject);
            const afterSupportId = nextObjectAfterSupport ? getObjectUniqueId(nextObjectAfterSupport) : null;
            if (!nextObjectAfterSupport || (afterSupportId && visitedObjects.has(afterSupportId))) {
                break;
            }

            const supportNextCableName = nextCableForSupport.properties.get('cableName') || getCableDescription(nextCableForSupport.properties.get('cableType'));
            const supportNextCableId = nextCableForSupport.properties.get('uniqueId');

                        path.push({
                type: 'cable',
                cableId: supportNextCableId,
                cableName: supportNextCableName,
                fiberNumber: currentFiberNumber,
                cable: nextCableForSupport
            });

                        currentCable = nextCableForSupport;
            currentCableId = supportNextCableId;
            previousObject = currentObject;
            currentObject = nextObjectAfterSupport;

        } else {

                        break;
        }
    }

    return { path, iterations };
}

function showFiberTrace(cableId, fiberNumber) {
    runFiberTraceWithLoading({
        title: 'Трассировка · волокно ' + fiberNumber,
        subtitle: 'Маршрут по кабелю'
    }, function(ctl) {
        return (async function() {
            if (ctl && ctl.setProgress) ctl.setProgress('Строим маршрут…', 'Обходим кабели и сварки', 25);
            if (ctl && ctl.yield) await ctl.yield(16);
            if (ctl && ctl.isCancelled && ctl.isCancelled()) return;
            var result = traceFiberPath(cableId, fiberNumber);
            if (result.error) {
                failFiberTraceLoading('Ошибка трассировки: ' + result.error, false);
                return;
            }
            if (ctl && ctl.setProgress) ctl.setProgress('Строим схему волокон…', 'Кассеты и сварки', 70);
            if (ctl && ctl.yield) await ctl.yield(24);
            if (ctl && ctl.isCancelled && ctl.isCancelled()) return;
            var path = result.path;
            var pathHtml = renderOnePathToTraceHtml(path, 1);
            var bodyHtml = (typeof appendFiberTraceExtrasHtmlAsync === 'function')
                ? await appendFiberTraceExtrasHtmlAsync(pathHtml.html, [path], ctl)
                : appendFiberTraceExtrasHtml(pathHtml.html, [path]);
            if (ctl && ctl.setProgress) ctl.setProgress('Готово', 'Открываем трассировку', 100);
            if (ctl && ctl.yield) await ctl.yield(20);
            if (ctl && ctl.isCancelled && ctl.isCancelled()) return;
            openFiberTraceModal({
                title: 'Трассировка · волокно ' + fiberNumber,
                subtitle: 'Маршрут по кабелю',
                bodyHtml: bodyHtml,
                paths: [path]
            });
        })();
    });
}

let traceHighlightObjects = [];
var traceHighlightClearTimer = null;
var traceReturnContext = null;
var fiberTraceLoadingToken = 0;

function wrapFiberTraceStudioSlots(schematicHtml, stepsHtml, paths) {
    var extras = '';
    extras += '<!--trace-slot:schematic-->' + (schematicHtml || '') + '<!--/trace-slot:schematic-->';
    extras += '<!--trace-slot:steps-->' + (stepsHtml || '');
    if (window.FiberTrace && FiberTrace.buildFreeFibersHtml) {
        extras += FiberTrace.buildFreeFibersHtml(paths || []);
    }
    extras += '<!--/trace-slot:steps-->';
    if (window.FiberTrace && FiberTrace.buildTraceActionsHtml) {
        extras += FiberTrace.buildTraceActionsHtml();
    }
    return extras;
}

function appendFiberTraceExtrasHtml(bodyHtml, paths) {
    bodyHtml = bodyHtml || '';
    var schematicHtml = '';
    if (window.FiberTrace && FiberTrace.buildTraceSchematicsHtml) {
        try {
            schematicHtml = FiberTrace.buildTraceSchematicsHtml(paths || []);
        } catch (err) {
            var msg = (err && err.message) ? err.message : 'Не удалось построить схему';
            schematicHtml = '<div class="trace-schematic-error">' +
                '<div class="fiber-trace-loading-title">Схема не построена</div>' +
                '<div class="fiber-trace-loading-hint">' + escapeHtml(msg) + '</div></div>';
        }
    }
    return wrapFiberTraceStudioSlots(schematicHtml, bodyHtml, paths);
}

function appendFiberTraceExtrasHtmlAsync(bodyHtml, paths, ctl) {
    bodyHtml = bodyHtml || '';
    return Promise.resolve().then(function () {
        if (!(window.FiberTrace && FiberTrace.buildTraceSchematicsHtmlAsync)) {
            return appendFiberTraceExtrasHtml(bodyHtml, paths);
        }
        return FiberTrace.buildTraceSchematicsHtmlAsync(paths || [], ctl).then(function (schematicHtml) {
            return wrapFiberTraceStudioSlots(schematicHtml || '', bodyHtml, paths);
        }).catch(function (err) {
            var msg = (err && err.message) ? err.message : 'Не удалось построить схему';
            var schematicHtml = '<div class="trace-schematic-error">' +
                '<div class="fiber-trace-loading-title">Схема не построена</div>' +
                '<div class="fiber-trace-loading-hint">' + escapeHtml(msg) + '</div></div>';
            return wrapFiberTraceStudioSlots(schematicHtml, bodyHtml, paths);
        });
    });
}
window.appendFiberTraceExtrasHtmlAsync = appendFiberTraceExtrasHtmlAsync;

function showFiberTraceLoadingShell(options) {
    options = options || {};
    saveTraceReturnContext();
    var modal = document.getElementById('infoModal');
    var titleEl = document.getElementById('modalTitle');
    var content = document.getElementById('modalInfo');
    if (!modal || !content) return;

    if (typeof resetInfoModalFiberLayout === 'function') resetInfoModalFiberLayout();
    if (typeof updateInfoModalChrome === 'function') updateInfoModalChrome(null, '');
    modal.setAttribute('data-trace-view', '1');
    modal.setAttribute('data-trace-loading', '1');
    modal.classList.remove(
        'fiber-management-modal-open',
        'fiber-management-modal-open--edit',
        'fiber-management-modal-open--view',
        'modal--centered'
    );
    var header = document.getElementById('fiberModalHeader');
    if (header) header.classList.add('fiber-modal-header--trace');
    if (titleEl) titleEl.textContent = options.title || 'Трассировка';

    var subEl = document.getElementById('modalTitleSub');
    if (subEl) {
        if (options.subtitle) {
            subEl.hidden = false;
            subEl.textContent = options.subtitle;
        } else {
            subEl.hidden = true;
            subEl.textContent = '';
        }
    }

    var returnLabel = traceReturnContext ? traceReturnContext.label : null;
    var backLabel = returnLabel
        ? ('← ' + String(returnLabel))
        : '← Назад';
    content.innerHTML =
        '<div class="fiber-trace-loading-overlay" aria-busy="true" role="status" aria-live="polite">' +
        '<div class="fiber-trace-loading-bg" aria-hidden="true">' +
        '<div class="fiber-trace-loading-wash"></div>' +
        '<div class="fiber-trace-loading-orb fiber-trace-loading-orb--a"></div>' +
        '<div class="fiber-trace-loading-orb fiber-trace-loading-orb--b"></div>' +
        '<div class="fiber-trace-loading-orb fiber-trace-loading-orb--c"></div>' +
        '<div class="fiber-trace-loading-mesh"></div>' +
        '<div class="fiber-trace-loading-horizon"></div>' +
        '<div class="fiber-trace-loading-rings">' +
        '<span class="fiber-trace-loading-ring fiber-trace-loading-ring--1"></span>' +
        '<span class="fiber-trace-loading-ring fiber-trace-loading-ring--2"></span>' +
        '<span class="fiber-trace-loading-ring fiber-trace-loading-ring--3"></span>' +
        '</div>' +
        '<div class="fiber-trace-loading-vignette"></div>' +
        '</div>' +
        '<button type="button" class="fiber-trace-loading-back trace-back-btn" title="Вернуться">' +
        escapeHtml(backLabel) +
        '</button>' +
        '<div class="fiber-trace-loading-stage">' +
        '<div class="fiber-trace-loading-mark-wrap" aria-hidden="true">' +
        '<span class="fiber-trace-loading-mark-ring"></span>' +
        '<span class="fiber-trace-loading-mark-ring fiber-trace-loading-mark-ring--delay"></span>' +
        '<div class="fiber-trace-loading-mark">' +
        '<svg class="fiber-trace-loading-mark-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
        '<circle class="fiber-trace-loading-mark-a" cx="5" cy="12" r="2.5" fill="currentColor" stroke="none"></circle>' +
        '<circle class="fiber-trace-loading-mark-b" cx="19" cy="12" r="2.5" fill="currentColor" stroke="none"></circle>' +
        '<path class="fiber-trace-loading-mark-line" d="M8 12h8"></path>' +
        '</svg></div></div>' +
        '<p class="fiber-trace-loading-brand">Трассировка</p>' +
        '<div class="fiber-trace-loading-bar" aria-hidden="true">' +
        '<span class="fiber-trace-loading-bar-fill" data-fiber-trace-loading-bar></span>' +
        '</div>' +
        '<p class="fiber-trace-loading-title" data-fiber-trace-loading-title>Строим маршрут…</p>' +
        '<p class="fiber-trace-loading-hint" data-fiber-trace-loading-hint>Считаем сварки, порты и ветки по сети</p>' +
        '</div></div>';

    var backBtn = content.querySelector('.fiber-trace-loading-back');
    if (backBtn) {
        backBtn.addEventListener('click', function() {
            if (typeof returnFromTraceToObjectCard === 'function') returnFromTraceToObjectCard();
        });
    }

    if (typeof placeModalInfoNode === 'function') placeModalInfoNode(true);
    modal.style.display = 'flex';
    try {
        void modal.offsetHeight;
    } catch (e) {  }
}

function updateFiberTraceLoadingProgress(title, hint, progress) {
    var titleEl = document.querySelector('[data-fiber-trace-loading-title]');
    var hintEl = document.querySelector('[data-fiber-trace-loading-hint]');
    var barEl = document.querySelector('[data-fiber-trace-loading-bar]');
    var overlay = document.querySelector('.fiber-trace-loading-overlay');
    if (titleEl && title) titleEl.textContent = title;
    if (hintEl && hint) hintEl.textContent = hint;
    if (barEl) {
        if (progress == null || progress === false || !isFinite(Number(progress))) {
            barEl.classList.remove('fiber-trace-loading-bar-fill--determinate');
            barEl.style.width = '';
            if (overlay) overlay.setAttribute('data-trace-busy', '1');
        } else {
            var pct = Math.max(8, Math.min(100, Number(progress)));
            barEl.style.width = pct + '%';
            barEl.classList.add('fiber-trace-loading-bar-fill--determinate');
            if (overlay) overlay.removeAttribute('data-trace-busy');
        }
    }
}
window.updateFiberTraceLoadingProgress = updateFiberTraceLoadingProgress;

function failFiberTraceLoading(message, asWarning) {
    if (message) {
        if (asWarning && typeof showWarning === 'function') showWarning(message, 'Трассировка');
        else if (typeof showError === 'function') showError(message, 'Трассировка');
    }
    returnFromTraceToObjectCard();
}

function yieldFiberTraceToBrowser(ms) {
    return new Promise(function(resolve) {
        var wait = typeof ms === 'number' ? ms : 0;
        var afterPaint = function() {
            if (wait > 0) setTimeout(resolve, wait);
            else setTimeout(resolve, 0);
        };
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(function() {
                requestAnimationFrame(afterPaint);
            });
        } else {
            afterPaint();
        }
    });
}

function runFiberTraceWithLoading(options, workFn) {
    var token = ++fiberTraceLoadingToken;
    showFiberTraceLoadingShell(options || {});
    var ctl = {
        token: token,
        isCancelled: function() { return token !== fiberTraceLoadingToken; },
        setProgress: function(title, hint, progress) {
            if (token !== fiberTraceLoadingToken) return;
            updateFiberTraceLoadingProgress(title, hint, progress);
        },
        yield: yieldFiberTraceToBrowser
    };
    yieldFiberTraceToBrowser(48).then(function() {
        if (token !== fiberTraceLoadingToken) return;
        try {
            var result = workFn(ctl);
            if (result && typeof result.then === 'function') {
                return result.then(function() {}, function(err) {
                    if (token !== fiberTraceLoadingToken) return;
                    var msg = (err && err.message) ? err.message : 'Не удалось построить маршрут';
                    failFiberTraceLoading(msg, false);
                });
            }
        } catch (err) {
            if (token !== fiberTraceLoadingToken) return;
            var msg = (err && err.message) ? err.message : 'Не удалось построить маршрут';
            failFiberTraceLoading(msg, false);
        }
    });
}
window.runFiberTraceWithLoading = runFiberTraceWithLoading;

function saveTraceReturnContext() {
    if (!currentModalObject || !currentModalObject.properties) {
        traceReturnContext = null;
        return;
    }
    var type = currentModalObject.properties.get('type');
    var name = currentModalObject.properties.get('name') || getObjectTypeName(type);
    traceReturnContext = {
        object: currentModalObject,
        label: name,
        type: type
    };
}

function returnFromTraceToObjectCard() {
    var modal = document.getElementById('infoModal');
    if (modal) {
        modal.removeAttribute('data-trace-view');
        modal.removeAttribute('data-trace-loading');
        modal.classList.remove('modal--centered');
    }
    if (window.FiberTrace && FiberTrace.removeTraceModalPdfBar) {
        FiberTrace.removeTraceModalPdfBar();
    }
    var traceHeader = document.getElementById('fiberModalHeader');
    if (traceHeader) traceHeader.classList.remove('fiber-modal-header--trace');
    var ctx = traceReturnContext;
    traceReturnContext = null;
    fiberTraceLoadingToken++;
    if (ctx && ctx.object) {
        showObjectInfo(ctx.object);
        return;
    }
    if (typeof closeInfoModal === 'function') closeInfoModal();
}
window.returnFromTraceToObjectCard = returnFromTraceToObjectCard;

function openFiberTraceModal(options) {
    if (!traceReturnContext) saveTraceReturnContext();
    var modal = document.getElementById('infoModal');
    var titleEl = document.getElementById('modalTitle');
    var content = document.getElementById('modalInfo');
    if (!modal || !content) return;

    resetInfoModalFiberLayout();
    updateInfoModalChrome(null, '');
    modal.setAttribute('data-trace-view', '1');
    modal.removeAttribute('data-trace-loading');
    modal.classList.remove('fiber-management-modal-open', 'fiber-management-modal-open--edit', 'fiber-management-modal-open--view', 'modal--centered');
    var header = document.getElementById('fiberModalHeader');
    if (header) header.classList.add('fiber-modal-header--trace');
    titleEl.textContent = options.title || 'Трассировка';

    var subEl = document.getElementById('modalTitleSub');
    if (subEl) {
        if (options.subtitle) {
            subEl.hidden = false;
            subEl.textContent = options.subtitle;
        } else {
            subEl.hidden = true;
            subEl.textContent = '';
        }
    }

    var returnLabel = traceReturnContext ? traceReturnContext.label : null;
    var returnType = traceReturnContext ? traceReturnContext.type : null;
    var bodyHtml = options.bodyHtml || '';
    content.innerHTML = (window.FiberTrace && FiberTrace.buildTraceViewHtml)
        ? FiberTrace.buildTraceViewHtml(bodyHtml, returnLabel, returnType)
        : bodyHtml;

    window.currentTracePaths = options.paths || [];
    window.currentTracePath = (options.paths && options.paths.length) ? options.paths[0] : [];

    if (typeof placeModalInfoNode === 'function') placeModalInfoNode(true);
    modal.style.display = 'flex';
    modal.classList.remove('modal--centered');

    if (window.FiberTrace && FiberTrace.attachTraceModalHandlers) {
        FiberTrace.attachTraceModalHandlers(content);
    } else {
        attachTraceShowOnMapHandlers(content);
    }
}

function highlightTracePath() {
    clearTraceHighlight();

    var paths = window.currentTracePaths;
    if (!paths || !paths.length) {
        var single = window.currentTracePath;
        paths = (single && single.length) ? [single] : [];
    }
    if (!paths.length) return;

    var branchColors = ['#22c55e', '#16a34a', '#3b82f6', '#a855f7'];
    var allBounds = [];

    paths.forEach(function(path, pi) {
        var color = branchColors[pi % branchColors.length];
        if (window.FiberTrace && FiberTrace.buildHighlightGeometries) {
            var geom = FiberTrace.buildHighlightGeometries(path);
            geom.lines.forEach(function(line) {
                if (!line.coords || line.coords.length < 2) return;
                var highlightLine = new ymaps.Polyline(line.coords, {}, {
                    strokeColor: line.underground ? '#6366f1' : color,
                    strokeWidth: line.underground ? 6 : 8,
                    strokeOpacity: 0.78,
                    strokeStyle: line.underground ? 'shortdash' : 'dash',
                    zIndex: 1500 + pi
                });
                traceHighlightObjects.push(highlightLine);
                myMap.geoObjects.add(highlightLine);
                line.coords.forEach(function(c) { if (c && c.length >= 2) allBounds.push(c); });
            });
            geom.points.forEach(function(pt) {
                if (!pt.coords) return;
                var highlightCircle = new ymaps.Circle([pt.coords, 28], {}, {
                    fillColor: color,
                    fillOpacity: 0.45,
                    strokeColor: color,
                    strokeWidth: 2,
                    zIndex: 1501 + pi
                });
                traceHighlightObjects.push(highlightCircle);
                myMap.geoObjects.add(highlightCircle);
                allBounds.push(pt.coords);
            });
            return;
        }
        path.forEach(function(item) {
            if (item.type === 'cable' && item.cable && item.cable.geometry) {
                var coords = item.cable.geometry.getCoordinates();
                var highlightLine = new ymaps.Polyline(coords, {}, {
                    strokeColor: color,
                    strokeWidth: 8,
                    strokeOpacity: 0.7,
                    zIndex: 1500 + pi
                });
                traceHighlightObjects.push(highlightLine);
                myMap.geoObjects.add(highlightLine);
                if (Array.isArray(coords[0])) coords.forEach(function(c) { allBounds.push(c); });
                else allBounds.push(coords);
            } else if ((item.type === 'start' || item.type === 'object') && item.object && item.object.geometry) {
                var pt = item.object.geometry.getCoordinates();
                var highlightCircle = new ymaps.Circle([pt, 30], {}, {
                    fillColor: color,
                    fillOpacity: 0.5,
                    strokeColor: color,
                    strokeWidth: 3,
                    zIndex: 1500 + pi
                });
                traceHighlightObjects.push(highlightCircle);
                myMap.geoObjects.add(highlightCircle);
                allBounds.push(pt);
            }
        });
    });

    if (allBounds.length > 0) {
        myMap.setBounds(ymaps.util.bounds.fromPoints(allBounds), {
            checkZoomRange: true,
            zoomMargin: 60,
            duration: typeof mapMotionDuration === 'function' ? mapMotionDuration(450) : 450
        });
    }

    if (typeof AppMotion !== 'undefined' && AppMotion.startTraceFlow) {
        try {
            AppMotion.startTraceFlow(traceHighlightObjects.filter(function(o) {
                try {
                    var c = o.geometry && o.geometry.getCoordinates && o.geometry.getCoordinates();
                    return Array.isArray(c) && c.length >= 2 && Array.isArray(c[0]);
                } catch (e) { return false; }
            }));
        } catch (eFlow) {}
    }

    if (traceHighlightClearTimer) clearTimeout(traceHighlightClearTimer);
    traceHighlightClearTimer = setTimeout(function() {
        traceHighlightClearTimer = null;
        clearTraceHighlight();
    }, 15000);
}

function clearTraceHighlight() {
    if (typeof AppMotion !== 'undefined' && AppMotion.stopTraceFlow) {
        try { AppMotion.stopTraceFlow(); } catch (eStop) {}
    }
    if (traceHighlightClearTimer) {
        clearTimeout(traceHighlightClearTimer);
        traceHighlightClearTimer = null;
    }
    traceHighlightObjects.forEach(function(obj) {
        myMap.geoObjects.remove(obj);
    });
    traceHighlightObjects = [];
}

let nodeConnectionLines = [];
let onuConnectionLines = [];
let oltConnectionLines = [];
let splitterConnectionLines = [];
let splitterOutputConnectionLines = [];
let radioBridgeConnectionLines = [];

let nodeSelectionModalData = null;
let onuSelectionModalData = null;
let splitterSelectionModalData = null;
let splitterOutputOnuModalData = null;
let splitterOutputSplitterModalData = null;
let splitterOutputHostModalData = null;
var scrollToFiberAfterSleeveRender = null;
var savedFiberConnectionsScrollPos = null;

function getAvailableNodes() {
    return objects.filter(obj => 
        obj.properties && obj.properties.get('type') === 'node'
    );
}

function showNodeSelectionDialog(crossObj, cableId, fiberNumber) {
    if (crossObj && cableId != null && fiberNumber != null) {
        var existingNode = getHostAssignment(crossObj, 'nodeConnections', cableId, fiberNumber);
        if (existingNode && existingNode.nodeId) {
            showWarning('Волокно уже подключено к узлу.', 'Волокно занято');
            return;
        }
    }
    const nodes = getAvailableNodes();

        if (nodes.length === 0) {
        showWarning('Нет доступных узлов для подключения. Сначала создайте узел сети.', 'Нет узлов');
        return;
    }

    nodeSelectionModalData = {
        mode: 'fiber',
        crossObj: crossObj,
        cableId: cableId,
        fiberNumber: fiberNumber,
        nodes: nodes,
        phase: 'list'
    };

    const modal = document.getElementById('nodeSelectionModal');
    const fiberInfo = document.getElementById('nodeSelectionFiberInfo');
    const searchInput = document.getElementById('nodeSearchInput');

    fiberInfo.textContent = `Подключение волокна #${fiberNumber} к узлу: выберите узел, затем свободный оптический порт на коммутаторе.`;

    searchInput.value = '';

    renderNodeList(nodes, '');

    modal.style.display = 'block';

    setTimeout(() => searchInput.focus(), 100);
}

function renderNodeList(nodes, searchQuery) {
    const nodeListContainer = document.getElementById('nodeListContainer');

        if (nodes.length === 0) {
        nodeListContainer.innerHTML = `
            <div class="node-list-empty">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="12" y1="8" x2="12" y2="12"></line>
                    <line x1="12" y1="16" x2="12.01" y2="16"></line>
                </svg>
                <p>Нет доступных узлов</p>
            </div>
        `;
        return;
    }

    const query = searchQuery.toLowerCase().trim();
    const filteredNodes = query 
        ? nodes.filter(node => {
            const name = (node.properties.get('name') || 'Узел без имени').toLowerCase();
            return name.includes(query);
        })
        : nodes;

        if (filteredNodes.length === 0) {
        nodeListContainer.innerHTML = `
            <div class="node-list-no-results">
                Узлы не найдены по запросу "${searchQuery}"
            </div>
        `;
        return;
    }

    let html = '';
    filteredNodes.forEach((node, index) => {
        const name = node.properties.get('name') || 'Узел без имени';
        const coords = node.geometry.getCoordinates();
        const coordsStr = `${coords[0].toFixed(6)}, ${coords[1].toFixed(6)}`;
        const nodeIndex = nodes.indexOf(node);

        let displayName = escapeHtml(name);
        if (query) {
            const regex = new RegExp(`(${escapeRegExpForSearch(query)})`, 'gi');
            displayName = name.replace(regex, '<mark>$1</mark>');
        }

                html += `
            <div class="node-list-item" data-node-index="${nodeIndex}" onclick="selectNodeFromList(${nodeIndex})">
                <div class="node-list-item-icon">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <rect x="2" y="2" width="20" height="8" rx="2" ry="2"></rect>
                        <rect x="2" y="14" width="20" height="8" rx="2" ry="2"></rect>
                        <line x1="6" y1="6" x2="6.01" y2="6"></line>
                        <line x1="6" y1="18" x2="6.01" y2="18"></line>
                    </svg>
                </div>
                <div class="node-list-item-info">
                    <div class="node-list-item-name">${displayName}</div>
                    <div class="node-list-item-coords">${coordsStr}</div>
                </div>
            </div>
        `;
    });

        nodeListContainer.innerHTML = html;
}

function escapeRegExpForSearch(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function selectNodeFromList(nodeIndex) {
    if (!nodeSelectionModalData) return;

    const { nodes } = nodeSelectionModalData;
    if (nodeIndex < 0 || nodeIndex >= nodes.length) return;
    const nodeObj = nodes[nodeIndex];
    const opts = collectFreeSfpPortOptionsOnNode(nodeObj);
    if (!opts.length) {
        if (typeof showError === 'function') {
            showError('В этом узле нет коммутатора со свободным оптическим портом (SFP, SFP+, QSFP, Комбо). Добавьте коммутатор в карточке узла и укажите типы портов.', 'Нет оптического порта');
        }
        return;
    }
    nodeSelectionModalData.phase = 'sfp';
    nodeSelectionModalData.selectedNode = nodeObj;
    nodeSelectionModalData.sfpOptions = opts;
    renderNodeSfpPortSelectionUI();
}

function renderNodeSfpPortSelectionUI() {
    var d = nodeSelectionModalData;
    if (!d || d.phase !== 'sfp' || !d.selectedNode || !d.sfpOptions) return;
    var container = document.getElementById('nodeListContainer');
    var searchInput = document.getElementById('nodeSearchInput');
    var searchGroup = searchInput && searchInput.closest('.form-group');
    if (searchGroup) searchGroup.style.display = 'none';
    var nodeName = escapeHtml(d.selectedNode.properties.get('name') || 'Узел');
    var opts = d.sfpOptions;
    var selOpts = opts.map(function(o, idx) {
        return '<option value="' + idx + '">' + escapeHtml(o.switchLabel) + ' — порт ' + o.port + ' (' + escapeHtml(o.portTypeLabel) + ')</option>';
    }).join('');
    var htmlSfp = '<div style="padding: 8px 0;">';
    var sfpHint = d.mode === 'splitterOutputNode'
        ? 'Выход сплиттера подключается к выбранному SFP-порту коммутатора.'
        : 'Волокно с кросса занимает выбранный SFP-порт на коммутаторе.';
    htmlSfp += '<p style="font-size: 0.875rem; color: var(--text-secondary); margin-bottom: 12px;">Узел: <strong>' + nodeName + '</strong>. ' + sfpHint + '</p>';
    htmlSfp += '<div class="form-group" style="margin-bottom: 12px;"><label for="nodeFiberSfpSelect" style="font-size: 0.8125rem;">Порт коммутатора (SFP)</label>';
    htmlSfp += '<select id="nodeFiberSfpSelect" class="form-select">' + selOpts + '</select></div>';
    htmlSfp += '<div style="display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end;">';
    htmlSfp += '<button type="button" id="nodeFiberBackBtn" class="btn-secondary">Назад</button>';
    htmlSfp += '<button type="button" id="nodeFiberConfirmBtn" class="btn-primary">Подключить</button></div></div>';
    if (container) container.innerHTML = htmlSfp;
}

function backNodeSelectionToList() {
    var d = nodeSelectionModalData;
    if (!d) return;
    d.phase = 'list';
    d.selectedNode = null;
    d.sfpOptions = null;
    var searchInput = document.getElementById('nodeSearchInput');
    var searchGroup = searchInput && searchInput.closest('.form-group');
    if (searchGroup) searchGroup.style.display = '';
    if (typeof renderNodeList === 'function') renderNodeList(d.nodes, searchInput ? searchInput.value : '');
}

function confirmNodeFiberToSfpPort() {
    var d = nodeSelectionModalData;
    if (!d || d.phase !== 'sfp' || !d.selectedNode) return;
    var sel = document.getElementById('nodeFiberSfpSelect');
    var idx = sel && sel.value !== '' ? parseInt(sel.value, 10) : NaN;
    if (isNaN(idx) || !d.sfpOptions || idx < 0 || idx >= d.sfpOptions.length) {
        if (typeof showError === 'function') showError('Выберите порт SFP на коммутаторе.', 'Порт');
        return;
    }
    var opt = d.sfpOptions[idx];
    var nodeObj = d.selectedNode;
    closeNodeSelectionModal();
    if (d.mode === 'splitterOutputNode') {
        connectSplitterOutputToNode(d.hostObj, d.splitterId, d.outputIndex, nodeObj, opt.switchId, opt.port);
        return;
    }
    connectFiberToNode(d.crossObj, d.cableId, d.fiberNumber, nodeObj, opt.switchId, opt.port);
}

function closeNodeSelectionModal() {
    const modal = document.getElementById('nodeSelectionModal');
    if (modal) modal.style.display = 'none';
    var searchInput = document.getElementById('nodeSearchInput');
    var searchGroup = searchInput && searchInput.closest('.form-group');
    if (searchGroup) searchGroup.style.display = '';
    var title = modal && modal.querySelector('.group-balloon-title');
    if (title) title.textContent = 'Подключение волокна к узлу';
    var labels = modal ? modal.querySelectorAll('.modal-body .form-group > label') : [];
    if (labels[0]) labels[0].textContent = 'Поиск узла';
    if (labels[1]) labels[1].textContent = 'Выберите узел';
    if (searchInput) searchInput.placeholder = 'Введите имя узла...';
    nodeSelectionModalData = null;
}

function getAvailableOnus() {
    return objects.filter(function(obj) {
        if (!obj.properties || obj.properties.get('type') !== 'onu') return false;
        var uid = obj.properties.get('uniqueId') || getObjectUniqueId(obj);
        return !isOnuUsedInNetwork(uid);
    });
}

function getAvailableOnusForOltPort(oltObj, portNumber) {
    return getAvailableOnus().filter(function(onu) {
        return typeof hasObjectRoutingCoords === 'function' ? hasObjectRoutingCoords(onu) : !!(onu && onu.geometry);
    });
}

function getAvailableMediaConverters() {
    return objects.filter(function(obj) {
        if (!obj.properties || obj.properties.get('type') !== 'mediaConverter') return false;
        var uid = obj.properties.get('uniqueId') || getObjectUniqueId(obj);
        return typeof isMediaConverterUsedInNetwork === 'function'
            ? !isMediaConverterUsedInNetwork(uid)
            : true;
    });
}

function getAvailableMediaConvertersForOltPort(oltObj, portNumber) {
    return getAvailableMediaConverters().filter(function(mc) {
        return typeof hasObjectRoutingCoords === 'function' ? hasObjectRoutingCoords(mc) : !!(mc && mc.geometry);
    });
}

function setFiberTargetSelectionModalMode(mode) {
    var modal = document.getElementById('onuSelectionModal');
    if (!modal) return;
    var title = modal.querySelector('.group-balloon-title');
    var labels = modal.querySelectorAll('.modal-body .form-group > label');
    var searchInput = document.getElementById('onuSearchInput');
    var titleText = 'Подключение волокна к ONU';
    var searchLabel = 'Поиск ONU';
    var listLabel = 'Выберите ONU';
    var placeholder = 'Введите имя ONU...';
    if (mode === 'mediaConverter') {
        titleText = 'Подключение волокна к медиаконвертеру';
        searchLabel = 'Поиск медиаконвертера';
        listLabel = 'Выберите медиаконвертер';
        placeholder = 'Введите название медиаконвертера...';
    } else if (mode === 'radioBridge') {
        titleText = 'Прокладка кабеля к радиомосту';
        searchLabel = 'Поиск радиомоста';
        listLabel = 'Выберите радиомост';
        placeholder = 'Введите название радиомоста...';
    }
    if (title) title.textContent = titleText;
    if (labels[0]) labels[0].textContent = searchLabel;
    if (labels[1]) labels[1].textContent = listLabel;
    if (searchInput) searchInput.placeholder = placeholder;
}

function showOnuSelectionDialog(sleeveObj, cableId, fiberNumber) {
    if (!isFiberReachableToOlt(sleeveObj, cableId, fiberNumber)) {
        showWarning('ONU можно подключить только к ветке, связанной с OLT.', 'Нет OLT');
        return;
    }
    var existingOnu = getHostAssignment(sleeveObj, 'onuConnections', cableId, fiberNumber);
    if (existingOnu && existingOnu.onuId) {
        showWarning('Волокно уже подключено к ONU.', 'Волокно занято');
        return;
    }
    var existingMc = getHostAssignment(sleeveObj, 'mediaConverterConnections', cableId, fiberNumber);
    if (existingMc && existingMc.mediaConverterId) {
        showWarning('Волокно уже подключено к медиаконвертеру.', 'Волокно занято');
        return;
    }
    var existingRbOnu = getHostAssignment(sleeveObj, 'radioBridgeConnections', cableId, fiberNumber);
    if (existingRbOnu && existingRbOnu.radioBridgeId) {
        showWarning('Волокно уже подключено к радиомосту.', 'Волокно занято');
        return;
    }
    const onus = getAvailableOnus();
    if (onus.length === 0) {
        var hasAnyOnu = objects.some(function(o) { return o.properties && o.properties.get('type') === 'onu'; });
        showWarning(
            hasAnyOnu ? 'Нет свободных ONU. Все ONU уже подключены к сети — сначала отключите нужное ONU.' : 'Нет доступных ONU для подключения. Сначала создайте ONU на карте.',
            'Нет ONU'
        );
        return;
    }
    onuSelectionModalData = { mode: 'onu', sleeveObj: sleeveObj, cableId: cableId, fiberNumber: fiberNumber, targets: onus };
    const modal = document.getElementById('onuSelectionModal');
    const fiberInfo = document.getElementById('onuSelectionFiberInfo');
    const searchInput = document.getElementById('onuSearchInput');
    setFiberTargetSelectionModalMode('onu');
    if (fiberInfo) fiberInfo.textContent = 'Подключение волокна #' + fiberNumber + ' к ONU';
    if (searchInput) searchInput.value = '';
    renderOnuList('');
    if (modal) modal.style.display = 'block';
    setTimeout(function() { if (searchInput) searchInput.focus(); }, 100);
}

function showMediaConverterSelectionDialog(sleeveObj, cableId, fiberNumber) {
    const placeId = sleeveObj.properties.get('uniqueId');
    const stMcDlg = sleeveObj.properties.get('type');
    const usageOptsMcDlg = isCrossLikeHostType(stMcDlg) ? { atCrossId: placeId } : { atSleeveId: placeId };
    const usage = getFiberUsage(cableId, fiberNumber, usageOptsMcDlg);
    if (usage.used) {
        showError('Это волокно уже используется: ' + (usage.where || 'другое назначение') + '. Выберите свободное волокно.', 'Волокно занято');
        return;
    }
    var existingMcDlg = getHostAssignment(sleeveObj, 'mediaConverterConnections', cableId, fiberNumber);
    if (existingMcDlg && existingMcDlg.mediaConverterId) {
        showWarning('Волокно уже подключено к медиаконвертеру.', 'Волокно занято');
        return;
    }
    var existingOnuDlg = getHostAssignment(sleeveObj, 'onuConnections', cableId, fiberNumber);
    if (existingOnuDlg && existingOnuDlg.onuId) {
        showWarning('Волокно уже подключено к ONU.', 'Волокно занято');
        return;
    }
    var existingRbDlg = getHostAssignment(sleeveObj, 'radioBridgeConnections', cableId, fiberNumber);
    if (existingRbDlg && existingRbDlg.radioBridgeId) {
        showWarning('Волокно уже подключено к радиомосту.', 'Волокно занято');
        return;
    }
    const mcs = getAvailableMediaConverters();
    if (mcs.length === 0) {
        showWarning('Нет доступных медиаконвертеров. Сначала создайте медиаконвертер на карте.', 'Нет медиаконвертеров');
        return;
    }
    onuSelectionModalData = { mode: 'mediaConverter', sleeveObj: sleeveObj, cableId: cableId, fiberNumber: fiberNumber, targets: mcs };
    const modal = document.getElementById('onuSelectionModal');
    const fiberInfo = document.getElementById('onuSelectionFiberInfo');
    const searchInput = document.getElementById('onuSearchInput');
    setFiberTargetSelectionModalMode('mediaConverter');
    if (fiberInfo) fiberInfo.textContent = 'Подключение волокна #' + fiberNumber + ' к медиаконвертеру';
    if (searchInput) searchInput.value = '';
    renderOnuList('');
    if (modal) modal.style.display = 'block';
    setTimeout(function() { if (searchInput) searchInput.focus(); }, 100);
}

function showRadioBridgeSelectionDialog(sleeveObj, cableId, fiberNumber) {
    const placeId = sleeveObj.properties.get('uniqueId');
    const stRbDlg = sleeveObj.properties.get('type');
    const usageOptsRbDlg = isCrossLikeHostType(stRbDlg) ? { atCrossId: placeId } : { atSleeveId: placeId };
    const usage = getFiberUsage(cableId, fiberNumber, usageOptsRbDlg);
    if (usage.used) {
        showError('Это волокно уже используется: ' + (usage.where || 'другое назначение') + '. Выберите свободное волокно.', 'Волокно занято');
        return;
    }
    var existingRbDlg = getHostAssignment(sleeveObj, 'radioBridgeConnections', cableId, fiberNumber);
    if (existingRbDlg && existingRbDlg.radioBridgeId) {
        showWarning('Волокно уже подключено к радиомосту.', 'Волокно занято');
        return;
    }
    var existingMcDlg = getHostAssignment(sleeveObj, 'mediaConverterConnections', cableId, fiberNumber);
    if (existingMcDlg && existingMcDlg.mediaConverterId) {
        showWarning('Волокно уже подключено к медиаконвертеру.', 'Волокно занято');
        return;
    }
    var existingOnuDlg = getHostAssignment(sleeveObj, 'onuConnections', cableId, fiberNumber);
    if (existingOnuDlg && existingOnuDlg.onuId) {
        showWarning('Волокно уже подключено к ONU.', 'Волокно занято');
        return;
    }
    const rbs = typeof getAvailableRadioBridgesForFiber === 'function'
        ? getAvailableRadioBridgesForFiber()
        : (typeof getAvailableRadioBridges === 'function' ? getAvailableRadioBridges() : []);
    if (rbs.length === 0) {
        showWarning('Нет доступных радиомостов с оптическим портом (SFP). Создайте радиомост и выберите тип порта SFP.', 'Нет радиомостов');
        return;
    }
    onuSelectionModalData = { mode: 'radioBridge', sleeveObj: sleeveObj, cableId: cableId, fiberNumber: fiberNumber, targets: rbs };
    const modal = document.getElementById('onuSelectionModal');
    const fiberInfo = document.getElementById('onuSelectionFiberInfo');
    const searchInput = document.getElementById('onuSearchInput');
    setFiberTargetSelectionModalMode('radioBridge');
    if (fiberInfo) fiberInfo.textContent = 'Прокладка одноволоконного кабеля от волокна #' + fiberNumber + ' к радиомосту';
    if (searchInput) searchInput.value = '';
    renderOnuList('');
    if (modal) modal.style.display = 'block';
    setTimeout(function() { if (searchInput) searchInput.focus(); }, 100);
}

function renderOnuList(searchQuery) {
    if (!onuSelectionModalData) return;
    const mode = onuSelectionModalData.mode || 'onu';
    const targets = onuSelectionModalData.targets || [];
    const container = document.getElementById('onuListContainer');
    if (!container) return;
    if (targets.length === 0) {
        var emptyMsg = 'Нет доступных ONU';
        if (mode === 'mediaConverter') emptyMsg = 'Нет доступных медиаконвертеров';
        if (mode === 'radioBridge') emptyMsg = 'Нет доступных радиомостов';
        container.innerHTML = '<div class="node-list-empty"><p>' + emptyMsg + '</p></div>';
        return;
    }
    const query = (searchQuery || '').toLowerCase().trim();
    const defaultName = mode === 'mediaConverter' ? 'Медиаконвертер' : (mode === 'radioBridge' ? 'Радиомост' : 'ONU');
    const filtered = query ? targets.filter(function(o) {
        var name = (o.properties.get('name') || defaultName).toLowerCase();
        return name.indexOf(query) !== -1;
    }) : targets;
    if (filtered.length === 0) {
        var noResMsg = mode === 'mediaConverter' ? 'Медиаконвертеры не найдены по запросу' : (mode === 'radioBridge' ? 'Радиомосты не найдены по запросу' : 'ONU не найдены по запросу');
        container.innerHTML = '<div class="node-list-no-results">' + noResMsg + '</div>';
        return;
    }
    var html = '';
    filtered.forEach(function(obj) {
        var name = obj.properties.get('name') || defaultName;
        var idx = targets.indexOf(obj);
        html += '<div class="node-list-item" data-onu-index="' + idx + '" onclick="selectOnuFromList(' + idx + ')">';
        html += '<div class="node-list-item-info"><div class="node-list-item-name">' + escapeHtml(name) + '</div></div></div>';
    });
    container.innerHTML = html;
}

function selectOnuFromList(onuIndex) {
    if (!onuSelectionModalData) return;
    var data = onuSelectionModalData;
    var targets = data.targets || [];
    if (onuIndex < 0 || onuIndex >= targets.length) return;
    var mode = data.mode || 'onu';
    closeOnuSelectionModal();
    var infoModal = document.getElementById('infoModal');
    if (infoModal) infoModal.style.display = 'none';
    if (mode === 'mediaConverter') {
        startFiberRouting(data.sleeveObj, data.cableId, data.fiberNumber, 'mediaConverter', targets[onuIndex]);
    } else if (mode === 'radioBridge') {
        if (typeof startHostFiberToRadioBridgeCable === 'function') {
            startHostFiberToRadioBridgeCable(data.sleeveObj, data.cableId, data.fiberNumber, targets[onuIndex]);
        }
    } else if (mode === 'splitterOutputMc') {
        var spFacade = resolveSplitterObject(data.splitterId);
        if (spFacade) {
            startSplitterFiberRouting(spFacade, data.outputIndex, 'mediaConverter', targets[onuIndex], getObjectUniqueId(targets[onuIndex]));
        }
    } else {
        startFiberRouting(data.sleeveObj, data.cableId, data.fiberNumber, 'onu', targets[onuIndex]);
    }
}

function closeOnuSelectionModal() {
    var modal = document.getElementById('onuSelectionModal');
    if (modal) modal.style.display = 'none';
    onuSelectionModalData = null;
}
