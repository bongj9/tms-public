import { useEffect, useState } from 'react';

/**
 * 배포 감지 — 브라우저에 열어둔 화면이 구버전인지 알아낸다.
 *
 * Vite 는 빌드할 때마다 번들 파일명에 새 해시를 붙이므로(index-a1b2c3.js → index-d4e5f6.js),
 * index.html 안의 script 경로가 처음 받아둔 것과 달라졌으면 새 버전이 배포된 것이다.
 * 그래서 서버에 버전 API 나 version.json 을 따로 두지 않아도 된다.
 *
 * 개발 서버에서는 경로가 늘 /src/main.tsx 라 값이 변하지 않아 오탐이 없다.
 */
const CHECK_INTERVAL_MS = 5 * 60 * 1000;

// 현재 서버가 내려주는 index.html 의 script 경로들 — 배포 여부를 가르는 지문.
async function fetchBundleTag(): Promise<string | null> {
  try {
    // ponytail: no-store 에 더해 쿼리도 붙인다. 중간 프록시가 no-store 를 무시하고
    // 캐시된 index.html 을 돌려주면 배포를 영영 감지 못 하기 때문.
    const res = await fetch(`/index.html?_=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const html = await res.text();
    const tags = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => m[1]);
    return tags.length > 0 ? tags.join('|') : null;
  } catch {
    // 네트워크가 끊긴 것은 배포가 아니다 — 조용히 넘기고 다음 주기에 다시 본다.
    return null;
  }
}

export function useAppUpdate() {
  // 지금 서버에 올라가 있는 버전 지문. 처음 확인한 값과 달라진 뒤에만 채워진다.
  const [updatedTag, setUpdatedTag] = useState<string | null>(null);
  // 사용자가 [나중에] 로 닫은 버전. 그 뒤 또 배포되면 지문이 달라져 다시 뜬다.
  const [dismissedTag, setDismissedTag] = useState<string | null>(null);

  useEffect(() => {
    let baseTag: string | null = null;
    let stopped = false;

    const check = async () => {
      // 백그라운드 탭까지 5분마다 서버를 두드릴 이유가 없다.
      if (stopped || document.hidden) return;
      const tag = await fetchBundleTag();
      if (stopped || tag === null) return;
      if (baseTag === null) baseTag = tag;
      else if (tag !== baseTag) setUpdatedTag(tag);
    };

    void check();
    const timer = setInterval(() => void check(), CHECK_INTERVAL_MS);
    // 다른 일 보다 돌아왔을 때 5분을 기다리지 않고 바로 알려준다.
    const onVisible = () => void check();
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return {
    hasUpdate: updatedTag !== null && updatedTag !== dismissedTag,
    dismiss: () => setDismissedTag(updatedTag),
  };
}
