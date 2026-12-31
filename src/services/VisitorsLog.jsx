import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { supabase } from './SupabaseClient';
import { getSessionId, getVisitorId } from "./indexedDb/Storage";
import logger from '../utils/Logger';

const log = logger.scope('VisitorLog');

function getDeviceType() {
    const ua = navigator.userAgent || '';
    if (/ipad|tablet|playbook|silk/i.test(ua) && !/mobile/i.test(ua)) {
        return 'tablet';
    }
    if (/mobi|iphone|ipod|android.*mobile|windows phone/i.test(ua)) {
        return 'mobile';
    }
    return 'desktop';
}

export default function VisitorsLog() {
    const location = useLocation();

    useEffect(() => {
        const visitorId = getVisitorId();
        const sessionId = getSessionId();

        async function callFunction() {
            const { error } = await supabase.functions.invoke(
                'matra_visitors',
                {
                    body: {
                        // A query stringet (pl. /live/:user?key=...) szándékosan nem mentjük,
                        // hogy megosztási kulcsok ne kerüljenek a látogatási naplóba.
                        path: location.pathname,
                        referrer: document.referrer || null,
                        language: navigator.language,
                        visitor_id: visitorId,
                        session_id: sessionId,
                        device_type: getDeviceType(),
                    }
                }
            );
            if (error) log.error('database', error);
        }
        callFunction();
    }, [location.pathname]);

    return null;
}
