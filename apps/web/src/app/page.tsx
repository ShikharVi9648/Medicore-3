'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/authContext';
import { LoadingState } from '@/components/StateFeedback';

export default function HomePage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;
    if (user) {
      router.replace(`/portal/${user.portal}`);
    } else {
      router.replace('/login');
    }
  }, [user, isLoading, router]);

  return (
    <div className="mx-auto max-w-md p-10">
      <LoadingState label="Redirecting to your MediCore workspace..." />
    </div>
  );
}
