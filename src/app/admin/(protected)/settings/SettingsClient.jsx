'use client';
import RepriceMenu, { pricePlan } from '../../../../components/RepriceMenu';

import { useCallback, useEffect, useState } from 'react';
import AdminCard from '../../components/AdminCard.jsx';
import AdminForm from '../../components/AdminForm.jsx';
import AdminPageHeader from '../../components/AdminPageHeader.jsx';
import { FEATURE_DEFINITIONS, getDefaultEnabledFeatures, isFeatureEnabled } from '../../../../lib/features';

const DAY_ORDER = [
  { key: 'monday', label: 'Monday' },
  { key: 'tuesday', label: 'Tuesday' },
  { key: 'wednesday', label: 'Wednesday' },
  { key: 'thursday', label: 'Thursday' },
  { key: 'friday', label: 'Friday' },
  { key: 'saturday', label: 'Saturday' },
  { key: 'sunday', label: 'Sunday' },
];

const DEFAULT_OPENING_TIME = '08:00';
const DEFAULT_CLOSING_TIME = '23:00';

const createWorkingHours = (openingTime = DEFAULT_OPENING_TIME, closingTime = DEFAULT_CLOSING_TIME) =>
  DAY_ORDER.map(({ key }) => ({ day: key, openingTime, closingTime, closed: false }));

const createDisplayHours = (openingTime = DEFAULT_OPENING_TIME, closingTime = DEFAULT_CLOSING_TIME) => {
  const range = `${openingTime} – ${closingTime}`;
  return {
    weekday: `Sunday–Thursday: ${range}`,
    friday: `Friday: ${range}`,
    saturday: `Saturday: ${range}`,
  };
};

const withWorkingHours = (settings = {}) => {
  const fallbackOpeningTime = settings.openingTime || DEFAULT_OPENING_TIME;
  const fallbackClosingTime = settings.closingTime || DEFAULT_CLOSING_TIME;
  const provided = Array.isArray(settings.workingHoursByDay) ? settings.workingHoursByDay : [];
  const providedMap = new Map(provided.map((entry) => [entry.day, entry]));
  const workingHoursByDay = createWorkingHours(fallbackOpeningTime, fallbackClosingTime).map((entry) => {
    const found = providedMap.get(entry.day);
    if (!found) return entry;
    return {
      ...entry,
      openingTime: found.openingTime || entry.openingTime,
      closingTime: found.closingTime || entry.closingTime,
      closed: Boolean(found.closed),
    };
  });

  const fallbackDisplayHours = createDisplayHours(fallbackOpeningTime, fallbackClosingTime);
  const providedDisplayHours = (() => {
    if (!settings.displayHours) return null;
    if (typeof settings.displayHours === 'string') {
      try {
        const parsed = JSON.parse(settings.displayHours);
        if (parsed && typeof parsed === 'object') return parsed;
      } catch (error) {
        return null;
      }
    }

    if (typeof settings.displayHours === 'object') return settings.displayHours;
    return null;
  })();

  return {
    openingTime: fallbackOpeningTime,
    closingTime: fallbackClosingTime,
    allowCancelPaid: false,
    allowCancelInProgress: false,
    cancellationFee: 0,
    ...settings,
    workingHoursByDay,
    displayHours: {
      weekday: providedDisplayHours?.weekday || fallbackDisplayHours.weekday,
      friday: providedDisplayHours?.friday || fallbackDisplayHours.friday,
      saturday: providedDisplayHours?.saturday || fallbackDisplayHours.saturday,
    },
  };
};

async function apiRequest(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const data = await res.json();
  if (!data?.success) {
    throw new Error(data?.error || 'Request failed');
  }
  return data.data;
}

const defaultState = withWorkingHours({
  openingTime: DEFAULT_OPENING_TIME,
  closingTime: DEFAULT_CLOSING_TIME,
  allowCancelPaid: false,
  allowCancelInProgress: false,
  cancellationFee: 0,
});

const defaultAnnouncement = {
  message: '',
  isActive: false,
};

const PROFILE_FIELDS = [
  { key: 'restaurantName', label: 'Restaurant name', type: 'text', required: true },
  { key: 'tagline', label: 'Tagline', type: 'textarea', required: true },
  { key: 'cuisineType', label: 'Cuisine type', type: 'text', required: true },
  { key: 'whatsappNumber', label: 'WhatsApp number', type: 'tel', required: true },
  { key: 'whatsappLink', label: 'WhatsApp link', type: 'text' },
  { key: 'address', label: 'Address', type: 'textarea', required: true },
  { key: 'googleMapsUrl', label: 'Google Maps URL', type: 'text' },
  { key: 'googleMapsEmbedUrl', label: 'Google Maps embed URL', type: 'text' },
  { key: 'instagramUrl', label: 'Instagram URL', type: 'text' },
  { key: 'facebookUrl', label: 'Facebook URL', type: 'text' },
  { key: 'tiktokUrl', label: 'TikTok URL', type: 'text' },
  { key: 'linktreeUrl', label: 'Linktree URL', type: 'text' },
  { key: 'logoUrl', label: 'Logo URL', type: 'text' },
  { key: 'primaryColor', label: 'Primary color', type: 'color' },
  { key: 'secondaryColor', label: 'Secondary color', type: 'color' },
  { key: 'currency', label: 'Currency', type: 'text', required: true },
];

const defaultProfile = {
  ...PROFILE_FIELDS.reduce(
    (profile, field) => ({ ...profile, [field.key]: field.type === 'color' ? '#d6b15f' : '' }),
    {}
  ),
  secondaryColor: '#183b32',
  enabledFeatures: getDefaultEnabledFeatures(),
};

const featureGroups = FEATURE_DEFINITIONS.reduce((groups, feature) => {
  const group = groups.find((item) => item.category === feature.category);
  if (group) {
    group.features.push(feature);
    return groups;
  }
  return [...groups, { category: feature.category, features: [feature] }];
}, []);

export default function SettingsClient({ adminRole, initialSettings, initialAnnouncement, initialProfile }) {
  const [form, setForm] = useState(() => withWorkingHours(initialSettings || defaultState));
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(!initialSettings);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);
  const [announcementForm, setAnnouncementForm] = useState(() => ({
    ...defaultAnnouncement,
    ...(initialAnnouncement || {}),
  }));
  const [announcementLoading, setAnnouncementLoading] = useState(false);
  const [announcementFetching, setAnnouncementFetching] = useState(!initialAnnouncement);
  const [announcementError, setAnnouncementError] = useState(null);
  const [announcementMessage, setAnnouncementMessage] = useState(null);
  const [originalCurrency, original] = useState(initialProfile?.currency);
  const [prices, changePrices] = useState(null);
  const [profileForm, setProfileForm] = useState(() => ({
    ...defaultProfile,
    ...(initialProfile || {}),
  }));
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileFetching, setProfileFetching] = useState(!initialProfile);
  const [profileError, setProfileError] = useState(null);
  const [profileMessage, setProfileMessage] = useState(null);
  const canUpdateProfile = adminRole === 'ADMIN';

  const load = useCallback((signal) => {
    return apiRequest('/api/admin/settings')
      .then((data) => {
        if (signal?.aborted) return;
        setForm(withWorkingHours(data.settings || defaultState));
      })
      .catch((err) => {
        if (signal?.aborted) return;
        setError(err.message);
      })
      .finally(() => {
        if (!signal?.aborted) setFetching(false);
      });
  }, []);

  const loadAnnouncement = useCallback((signal) => {
    return apiRequest('/api/admin/announcement')
      .then((data) => {
        if (signal?.aborted) return;
        setAnnouncementForm({
          ...defaultAnnouncement,
          ...(data.announcement || {}),
        });
      })
      .catch((err) => {
        if (signal?.aborted) return;
        setAnnouncementError(err.message);
      })
      .finally(() => {
        if (!signal?.aborted) setAnnouncementFetching(false);
      });
  }, []);

  const loadProfile = useCallback((signal) => {
    return apiRequest('/api/admin/restaurant-profile')
      .then((data) => {
        if (signal?.aborted) return;
        original(data.profile?.currency);
        changePrices(null);
        setProfileForm({
          ...defaultProfile,
          ...(data.profile || {}),
        });
      })
      .catch((err) => {
        if (signal?.aborted) return;
        setProfileError(err.message);
      })
      .finally(() => {
        if (!signal?.aborted) setProfileFetching(false);
      });
  }, []);

  useEffect(() => {
    if (initialSettings) return;
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [initialSettings, load]);

  useEffect(() => {
    if (initialAnnouncement) return;
    const controller = new AbortController();
    loadAnnouncement(controller.signal);
    return () => controller.abort();
  }, [initialAnnouncement, loadAnnouncement]);

  useEffect(() => {
    if (initialProfile) return;
    const controller = new AbortController();
    loadProfile(controller.signal);
    return () => controller.abort();
  }, [initialProfile, loadProfile]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      const workingHours = form.workingHoursByDay?.length
        ? form.workingHoursByDay
        : createWorkingHours(form.openingTime, form.closingTime);
      const primaryDay = workingHours.find((entry) => entry.day === 'monday') || workingHours[0];

      await apiRequest('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          ...form,
          openingTime: primaryDay?.openingTime || form.openingTime,
          closingTime: primaryDay?.closingTime || form.closingTime,
          workingHoursByDay: workingHours,
          cancellationFee: Number(form.cancellationFee || 0),
          displayHours: form.displayHours,
        }),
      });
      setMessage('Settings updated successfully');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleAnnouncementSubmit = async (e) => {
    e.preventDefault();
    setAnnouncementLoading(true);
    setAnnouncementError(null);
    setAnnouncementMessage(null);
    try {
      const data = await apiRequest('/api/admin/announcement', {
        method: 'PUT',
        body: JSON.stringify({
          message: announcementForm.message,
          isActive: announcementForm.isActive,
        }),
      });
      setAnnouncementForm({
        ...defaultAnnouncement,
        ...(data.announcement || {}),
      });
      setAnnouncementMessage('Announcement updated successfully');
    } catch (err) {
      setAnnouncementError(err.message);
    } finally {
      setAnnouncementLoading(false);
    }
  };

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    if (!canUpdateProfile) {
      setProfileError('Only ADMIN users can update the restaurant profile.');
      return;
    }

    setProfileLoading(true);
    setProfileError(null);
    setProfileMessage(null);
    try {
      const payload = PROFILE_FIELDS.reduce(
        (values, field) => ({ ...values, [field.key]: profileForm[field.key] || '' }),
        { enabledFeatures: profileForm.enabledFeatures || [], repricing: pricePlan(prices, profileForm.currency) }
      );
      const data = await apiRequest('/api/admin/restaurant-profile', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      original(data.profile?.currency);
      changePrices(null);
      setProfileForm({
        ...defaultProfile,
        ...(data.profile || {}),
      });
      setProfileMessage('Restaurant profile updated successfully');
    } catch (err) {
      setProfileError(err.message);
    } finally {
      setProfileLoading(false);
    }
  };

  const handleChange = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleAnnouncementChange = (key, value) => {
    setAnnouncementForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleProfileChange = (key, value) => {
    if (key === 'currency') changePrices(null);
    setProfileForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleFeatureToggle = (key, checked) => {
    setProfileForm((prev) => {
      const current = Array.isArray(prev.enabledFeatures) ? prev.enabledFeatures : getDefaultEnabledFeatures();
      const enabledFeatures = checked
        ? [...new Set([...current, key])]
        : current.filter((featureKey) => featureKey !== key);

      return { ...prev, enabledFeatures };
    });
  };

  const handleDisplayHoursChange = (key, value) => {
    setForm((prev) => ({
      ...prev,
      displayHours: {
        ...createDisplayHours(prev.openingTime, prev.closingTime),
        ...(prev.displayHours || {}),
        [key]: value,
      },
    }));
  };

  const handleWorkingHoursChange = (dayKey, key, value) => {
    setForm((prev) => {
      const baseHours = prev.workingHoursByDay?.length
        ? prev.workingHoursByDay
        : createWorkingHours(prev.openingTime, prev.closingTime);

      const workingHoursByDay = baseHours.map((entry) =>
        entry.day === dayKey ? { ...entry, [key]: value } : entry
      );

      const nextForm = { ...prev, workingHoursByDay };
      if (dayKey === 'monday' && (key === 'openingTime' || key === 'closingTime')) {
        nextForm[key] = value;
      }

      return nextForm;
    });
  };

  const workingHours = form.workingHoursByDay?.length
    ? form.workingHoursByDay
    : createWorkingHours(form.openingTime, form.closingTime);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Restaurant settings"
        description="Manage opening hours and order cancellation policies."
      />

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}
      {message && (
        <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
          {message}
        </div>
      )}

      <AdminCard
        title="Restaurant profile"
        description="Manage public-facing restaurant identity, contact links, map URLs, logo, colors, and currency."
        actions={profileFetching && <span className="text-xs text-neutral-500">Refreshing...</span>}
      >
        {profileError && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {profileError}
          </div>
        )}
        {profileMessage && (
          <div className="mb-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
            {profileMessage}
          </div>
        )}
        {!canUpdateProfile && (
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            Only ADMIN users can update the restaurant profile.
          </div>
        )}

        <AdminForm
          onSubmit={handleProfileSubmit}
          submitLabel="Save profile"
          submitting={profileLoading}
          submitDisabled={!canUpdateProfile}
          secondaryAction={
            <button
              type="button"
              className="text-sm font-semibold text-neutral-700 underline"
              onClick={() => {
                setProfileFetching(true);
                setProfileError(null);
                setProfileMessage(null);
                loadProfile();
              }}
              disabled={profileFetching}
            >
              Reload
            </button>
          }
        >
          <div className="grid gap-4 md:grid-cols-2">
            {canUpdateProfile && originalCurrency && profileForm.currency !== originalCurrency && (
              <RepriceMenu to={profileForm.currency} plan={prices} change={changePrices} />
            )}
            {PROFILE_FIELDS.map((field) => (
              <div
                key={field.key}
                className={
                  field.type === 'textarea' || field.key === 'googleMapsEmbedUrl'
                    ? 'space-y-2 md:col-span-2'
                    : 'space-y-2'
                }
              >
                <label className="text-sm font-semibold text-neutral-800">{field.label}</label>
                {field.type === 'textarea' ? (
                  <textarea
                    className="min-h-[84px] w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm focus:border-primary focus:outline-none disabled:bg-neutral-50"
                    value={profileForm[field.key] || ''}
                    onChange={(e) => handleProfileChange(field.key, e.target.value)}
                    disabled={!canUpdateProfile}
                    required={field.required}
                  />
                ) : field.type === 'color' ? (
                  <div className="flex items-center gap-3">
                    <input
                      type="color"
                      className="h-10 w-14 rounded-lg border border-neutral-200 bg-white p-1 disabled:opacity-60"
                      value={profileForm[field.key] || '#d6b15f'}
                      onChange={(e) => handleProfileChange(field.key, e.target.value)}
                      disabled={!canUpdateProfile}
                    />
                    <input
                      type="text"
                      className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm focus:border-primary focus:outline-none disabled:bg-neutral-50"
                      value={profileForm[field.key] || ''}
                      onChange={(e) => handleProfileChange(field.key, e.target.value)}
                      disabled={!canUpdateProfile}
                      pattern="#[0-9a-fA-F]{6}"
                    />
                  </div>
                ) : (
                  <input
                    type={field.type}
                    className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm focus:border-primary focus:outline-none disabled:bg-neutral-50"
                    value={profileForm[field.key] || ''}
                    onChange={(e) => handleProfileChange(field.key, e.target.value)}
                    disabled={!canUpdateProfile}
                    required={field.required}
                  />
                )}
              </div>
            ))}
          </div>

          <div className="space-y-4 border-t border-neutral-200 pt-4">
            <div>
              <p className="text-sm font-semibold text-neutral-800">Enabled modules</p>
              <p className="text-sm text-neutral-600">
                Save module toggles for future packages. This batch only wires low-risk public visibility.
              </p>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              {featureGroups.map((group) => (
                <div key={group.category} className="rounded-lg border border-neutral-200 bg-neutral-50 p-3">
                  <p className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-neutral-500">
                    {group.category}
                  </p>
                  <div className="space-y-3">
                    {group.features.map((feature) => (
                      <label
                        key={feature.key}
                        className="flex items-start gap-3 rounded-lg bg-white p-3 text-sm shadow-sm"
                      >
                        <input
                          type="checkbox"
                          className="mt-1"
                          checked={isFeatureEnabled(profileForm.enabledFeatures, feature.key)}
                          onChange={(e) => handleFeatureToggle(feature.key, e.target.checked)}
                          disabled={!canUpdateProfile}
                        />
                        <span>
                          <span className="block font-semibold text-neutral-800">{feature.label}</span>
                          <span className="block text-xs leading-relaxed text-neutral-600">
                            {feature.description}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </AdminForm>
      </AdminCard>

      <AdminCard
        title="Operating hours & cancellations"
        description="Control when customers can book and how cancellations are handled."
        actions={fetching && <span className="text-xs text-neutral-500">Refreshing…</span>}
      >
        <AdminForm
          onSubmit={handleSubmit}
          submitLabel="Save settings"
          submitting={loading}
          secondaryAction={
            <button
              type="button"
              className="text-sm font-semibold text-neutral-700 underline"
              onClick={() => {
                setFetching(true);
                setError(null);
                setMessage(null);
                load();
              }}
              disabled={fetching}
            >
              Reload
            </button>
          }
        >
          <div className="space-y-3">
            <div>
              <p className="text-sm font-semibold text-neutral-800">Working hours</p>
              <p className="text-sm text-neutral-600">Configure opening and closing times for each day.</p>
            </div>
            <div className="overflow-hidden rounded-lg border border-neutral-200">
              <table className="min-w-full divide-y divide-neutral-200 text-sm">
                <thead className="bg-neutral-50 text-left text-xs font-semibold uppercase text-neutral-600">
                  <tr>
                    <th className="px-4 py-3">Day</th>
                    <th className="px-4 py-3">Opens</th>
                    <th className="px-4 py-3">Closes</th>
                    <th className="px-4 py-3">Closed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {DAY_ORDER.map(({ key, label }) => {
                    const daySettings = workingHours.find((entry) => entry.day === key) || {
                      day: key,
                      openingTime: form.openingTime,
                      closingTime: form.closingTime,
                      closed: false,
                    };

                    return (
                      <tr key={key} className="align-middle">
                        <td className="px-4 py-3 text-sm font-semibold text-neutral-800">{label}</td>
                        <td className="px-4 py-3">
                          <input
                            type="time"
                            className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm focus:border-primary focus:outline-none"
                            value={daySettings.openingTime}
                            onChange={(e) => handleWorkingHoursChange(key, 'openingTime', e.target.value)}
                            disabled={daySettings.closed}
                            required
                          />
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="time"
                            className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm focus:border-primary focus:outline-none"
                            value={daySettings.closingTime}
                            onChange={(e) => handleWorkingHoursChange(key, 'closingTime', e.target.value)}
                            disabled={daySettings.closed}
                            required
                          />
                        </td>
                        <td className="px-4 py-3">
                          <label className="flex items-center gap-2 text-sm font-semibold text-neutral-800">
                            <input
                              type="checkbox"
                              checked={!!daySettings.closed}
                              onChange={(e) => handleWorkingHoursChange(key, 'closed', e.target.checked)}
                            />
                            Closed
                          </label>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-2">
              <label className="text-sm font-semibold text-neutral-800">Weekday hours (Sun–Thu)</label>
              <input
                type="text"
                className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm focus:border-primary focus:outline-none"
                value={form.displayHours?.weekday || ''}
                onChange={(e) => handleDisplayHoursChange('weekday', e.target.value)}
                placeholder="Sunday–Thursday: 12:00 PM – 2:00 AM"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-semibold text-neutral-800">Friday hours</label>
              <input
                type="text"
                className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm focus:border-primary focus:outline-none"
                value={form.displayHours?.friday || ''}
                onChange={(e) => handleDisplayHoursChange('friday', e.target.value)}
                placeholder="Friday: 1:00 PM – 2:00 AM"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-semibold text-neutral-800">Saturday hours (optional)</label>
              <input
                type="text"
                className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm focus:border-primary focus:outline-none"
                value={form.displayHours?.saturday || ''}
                onChange={(e) => handleDisplayHoursChange('saturday', e.target.value)}
                placeholder="Saturday: 12:00 PM – 2:00 AM"
              />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <label className="flex items-center gap-3 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm font-semibold text-neutral-800">
              <input
                type="checkbox"
                checked={!!form.allowCancelPaid}
                onChange={(e) => handleChange('allowCancelPaid', e.target.checked)}
              />
              Allow cancellation for paid orders
            </label>
            <label className="flex items-center gap-3 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm font-semibold text-neutral-800">
              <input
                type="checkbox"
                checked={!!form.allowCancelInProgress}
                onChange={(e) => handleChange('allowCancelInProgress', e.target.checked)}
              />
              Allow cancellation in progress
            </label>
            <div className="space-y-2">
              <label className="text-sm font-semibold text-neutral-800">Cancellation fee (AED)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm focus:border-primary focus:outline-none"
                value={form.cancellationFee}
                onChange={(e) => handleChange('cancellationFee', e.target.value)}
              />
            </div>
          </div>
        </AdminForm>
      </AdminCard>

      <AdminCard
        title="Announcement banner"
        description="Display a short notice at the top of public pages."
        actions={announcementFetching && <span className="text-xs text-neutral-500">Refreshing…</span>}
      >
        {announcementError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {announcementError}
          </div>
        )}
        {announcementMessage && (
          <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
            {announcementMessage}
          </div>
        )}

        <AdminForm
          onSubmit={handleAnnouncementSubmit}
          submitLabel="Save announcement"
          submitting={announcementLoading}
          secondaryAction={
            <button
              type="button"
              className="text-sm font-semibold text-neutral-700 underline"
              onClick={() => {
                setAnnouncementFetching(true);
                setAnnouncementError(null);
                setAnnouncementMessage(null);
                loadAnnouncement();
              }}
              disabled={announcementFetching}
            >
              Reload
            </button>
          }
        >
          <div className="space-y-2">
            <label className="text-sm font-semibold text-neutral-800">Announcement message</label>
            <textarea
              className="min-h-[96px] w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm focus:border-primary focus:outline-none"
              value={announcementForm.message || ''}
              onChange={(e) => handleAnnouncementChange('message', e.target.value)}
              placeholder="Share a short update with guests"
              maxLength={280}
            />
            <p className="text-xs text-neutral-500">
              Keep it short and clear. Changes appear instantly on public pages.
            </p>
          </div>
          <label className="flex items-center gap-3 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm font-semibold text-neutral-800">
            <input
              type="checkbox"
              checked={!!announcementForm.isActive}
              onChange={(e) => handleAnnouncementChange('isActive', e.target.checked)}
            />
            Show announcement on the website
          </label>
        </AdminForm>
      </AdminCard>
    </div>
  );
}
