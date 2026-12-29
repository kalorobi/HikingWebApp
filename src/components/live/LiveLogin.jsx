import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { checkUser } from '../../services/supabase/LoginSupabase';
import { setSession } from '../../services/indexedDb/Storage';
import './LiveLogin.css';

// a sessionStorage cache-kulcsot a userhez kötjük, NEM egyetlen globális
// "session_auth" kulcsot használunk mindenkire - így ha valaki egymás után
// több túrázó linkjét/kódját nyitja meg ugyanabban a böngészőben (pl. családi
// gépen), nem kaphatja vissza tévedésből egy MÁSIK user korábban cache-elt
// auth-ját.
function sessionCacheKey(user) {
  return `session_auth:${user}`;
}

export default function LiveLogin({ auth, setAuth }) {
  const navigate = useNavigate();
  const [userName, setUserName] = useState(auth.user ?? '');
  const [password, setPassword] = useState(auth.key ?? '');
  const [error, setError] = useState(null);
  const [isChecking, setIsChecking] = useState(() => Boolean(auth.user && auth.key && !auth.is_ok));

  // közös belépési logika - kézi beírásnál hívjuk, és sikeres belépéskor átírja
  // az URL-t /live/:user?key=...-re, hogy F5 után is működjön.
  async function attemptLogin(userVal, keyVal, { shouldNavigate }) {
    if (!userVal || !keyVal) return;

    const cached = sessionStorage.getItem(sessionCacheKey(userVal));
    if (cached) {
      const parsed = JSON.parse(cached);
      // csak akkor fogadjuk el a cache-t, ha a kód is egyezik - ha ugyanahhoz
      // a userhez időközben MÁS kódot osztottak ki (pl. csere/visszavonás),
      // a cache ne írja felül csendben az új próbálkozást
      if (parsed.key === keyVal) {
        setAuth(parsed);
        if (shouldNavigate) {
          navigate(`/live/${userVal}?key=${encodeURIComponent(keyVal)}`, { replace: true });
        }
        return;
      }
    }

    setIsChecking(true);
    setError(null);
    try {
      const userId = await checkUser(userVal, keyVal);
      if (!userId) {
        setError('Hibás felhasználónév vagy kód.');
        return;
      }

      const updatedAuth = { user: userVal, key: keyVal, user_id: userId, is_ok: true };
      setAuth(updatedAuth);
      setSession({ key: sessionCacheKey(userVal), value: JSON.stringify(updatedAuth) });

      if (shouldNavigate) {
        navigate(`/live/${userVal}?key=${encodeURIComponent(keyVal)}`, { replace: true });
      }
    } catch {
      setError('Kapcsolati hiba. Próbáld újra.');
    } finally {
      setIsChecking(false);
    }
  }

  // linkből (URL user+key) érkező automatikus ellenőrzés, csak mountkor
  // (a sessionStorage cache-t már a Live.jsx useState inicializátora betöltötte)
  useEffect(() => {
    if (!auth.user || !auth.key || auth.is_ok) return;
    let cancelled = false;

    async function verifyLink() {
      try {
        const userId = await checkUser(auth.user, auth.key);
        if (cancelled) return;
        if (!userId) {
          setError('Hibás felhasználónév vagy kód.');
          return;
        }
        const updatedAuth = { user: auth.user, key: auth.key, user_id: userId, is_ok: true };
        setAuth(updatedAuth);
        setSession({ key: sessionCacheKey(auth.user), value: JSON.stringify(updatedAuth) });
      } catch {
        if (!cancelled) setError('Kapcsolati hiba. Próbáld újra.');
      } finally {
        if (!cancelled) setIsChecking(false);
      }
    }

    verifyLink();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSubmit(e) {
    e.preventDefault();
    attemptLogin(userName, password, { shouldNavigate: true });
    //attemptLogin(auth.user, auth.key, { shouldNavigate: true });
  }

  return (
    <div className='modal-overlay overlay'>
      <form onSubmit={handleSubmit} className='modal form'>
        <h4>Bejelentkezés:</h4>

        <input
          type="text"
          placeholder="Túrázó:"
          value={userName}
          onChange={e => setUserName(e.target.value)}
          className='input'
          autoComplete="username"
        />
        <input
          type="password"
          placeholder="Jelszó:"
          value={password}
          onChange={e => setPassword(e.target.value)}
          className='input'
          autoComplete="off"
        />

        {error && (
          <div className='text-error'>
            {error}
          </div>
        )}

        <button type="submit" className='btn btn-primary' disabled={isChecking}>
          {isChecking ? 'Ellenőrzés...' : 'OK'}
        </button>
      </form>
    </div>
  );
}