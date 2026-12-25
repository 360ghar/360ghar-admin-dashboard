import React, { useState } from 'react'
import { useForm } from 'react-hook-form'
import type { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { Mail, Phone } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { useToast } from '@/hooks/use-toast'
import { useAppDispatch } from '@/hooks/redux'
import { setCredentials } from '@/features/auth/slices/authSlice'
import {
  useGetProfileQuery,
  useUpdateProfileMutation,
  useUpdatePreferencesMutation,
  useUpdateLocationMutation,
  useUpdatePrivacySettingsMutation,
} from '@/features/users/api/usersApi'
import { useGetAssignedAgentQuery } from '@/features/agents/api/agentsApi'
import {
  userProfileSchema,
  userPreferencesSchema,
  type UserProfileFormValues,
  type UserPreferencesFormValues,
} from '@/features/users/validations'
import { LoadingState } from '@/components/ui/loading-state'
import { ErrorState } from '@/components/ui/error-state'
import { getErrorMessage, isApiError } from '@/lib/errors'
import { applyServerValidation } from '@/lib/formErrors'
import FadeContent from '@/components/reactbits/FadeContent'
import ProfileTab from '@/features/users/components/ProfileTab'
import PreferencesTab from '@/features/users/components/PreferencesTab'
import LocationTab from '@/features/users/components/LocationTab'
import { PROPERTY_PURPOSES, PROPERTY_TYPES } from '@/features/properties/constants'
import type { PropertyPurpose, PropertyType, UserUpdate } from '@/types'

const UserProfilePage: React.FC = () => {
  const { toast } = useToast()
  const dispatch = useAppDispatch()
  const [activeTab, setActiveTab] = useState<'profile' | 'preferences' | 'location'>('profile')
  const [selectedLocations, setSelectedLocations] = useState<string[]>([])
  const [selectedPropertyTypes, setSelectedPropertyTypes] = useState<string[]>([])
  const allowedPurposes = PROPERTY_PURPOSES.map((p) => p.value)
  const isPurpose = (value: string): value is PropertyPurpose =>
    allowedPurposes.some((purpose) => purpose === value)
  const isPropertyType = (value: string): value is PropertyType =>
    PROPERTY_TYPES.some((type) => type.value === value)

  const { data: profile, isLoading: profileLoading, error: profileError, refetch: refetchProfile } = useGetProfileQuery()
  const { data: assignedAgent, error: assignedAgentError, refetch: refetchAssignedAgent } = useGetAssignedAgentQuery()
  const [updateProfile, { isLoading: updatingProfile }] = useUpdateProfileMutation()
  const [updatePreferences, { isLoading: updatingPreferences }] = useUpdatePreferencesMutation()
  const [updateLocation, { isLoading: updatingLocation }] = useUpdateLocationMutation()
  const [updatePrivacySettings] = useUpdatePrivacySettingsMutation()

  const handleUpdatePrivacy = async (settings: {
    show_phone?: boolean
    show_email?: boolean
    allow_location_tracking?: boolean
  }) => {
    try {
      // Partial merge: send only the keys that changed.
      await updatePrivacySettings(settings).unwrap()
      toast({ title: 'Privacy updated', description: 'Your privacy settings have been saved.' })
    } catch (e: unknown) {
      toast({
        title: 'Update Failed',
        description: getErrorMessage(e, 'Failed to update privacy settings.'),
        variant: 'destructive',
      })
    }
  }

  const profileForm = useForm<z.input<typeof userProfileSchema>, unknown, UserProfileFormValues>({
    resolver: zodResolver(userProfileSchema),
    defaultValues: {
      full_name: '',
      phone: '',
      date_of_birth: '',
    },
  })

  const preferencesForm = useForm<z.input<typeof userPreferencesSchema>, unknown, UserPreferencesFormValues>({
    resolver: zodResolver(userPreferencesSchema),
    defaultValues: {
      property_type: [],
      purpose: undefined,
      location_preference: [],
    },
  })

  React.useEffect(() => {
    if (profile) {
      profileForm.reset({
        full_name: profile.full_name || '',
        phone: profile.phone || '',
        date_of_birth: profile.date_of_birth || '',
      })
      if (profile.preferences) {
        const prefs = profile.preferences
        const locations = prefs.location_preference || []
        const types = prefs.property_type || []
        setSelectedLocations(locations)
        setSelectedPropertyTypes(types)
        preferencesForm.reset({
          property_type: types,
          purpose: prefs.purpose && isPurpose(prefs.purpose) ? prefs.purpose : undefined,
          budget_min: prefs.budget_min ?? undefined,
          budget_max: prefs.budget_max ?? undefined,
          bedrooms_min: prefs.bedrooms_min ?? undefined,
          bedrooms_max: prefs.bedrooms_max ?? undefined,
          area_min: prefs.area_min ?? undefined,
          area_max: prefs.area_max ?? undefined,
          location_preference: locations,
          max_distance_km: prefs.max_distance_km ?? undefined,
        })
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- isPurpose is stable; only re-sync when profile changes
  }, [profile, profileForm, preferencesForm])

  const handleProfileSubmit = async (data: UserProfileFormValues) => {
    profileForm.clearErrors()
    // Compare with the loaded profile instead of RHF dirty flags (those are only tracked when read during render).
    // Send only what changed. A blank phone is never sent (the backend ignores "" and rejects null),
    // and a blank date of birth is sent as null so it clears the stored date.
    const payload: UserUpdate = {}
    const fullName = data.full_name.trim()
    const phone = data.phone?.trim() ?? ''
    const dateOfBirth = data.date_of_birth?.trim() ?? ''
    if (!phone && profile?.phone) { profileForm.setError('phone', { type: 'validate', message: 'A phone number cannot be removed here. Enter a new number to change it.' }); return }
    if (fullName !== (profile?.full_name ?? '')) payload.full_name = fullName
    if (phone && phone !== (profile?.phone ?? '')) payload.phone = phone
    if (dateOfBirth !== (profile?.date_of_birth ?? '')) payload.date_of_birth = dateOfBirth || null
    if (Object.keys(payload).length === 0) {
      toast({ title: 'No changes', description: 'Edit a field before saving.' })
      return
    }
    try {
      dispatch(setCredentials({ user: await updateProfile(payload).unwrap() }))
      toast({ title: 'Profile Updated', description: 'Your profile has been updated successfully.' })
    } catch (e: unknown) {
      applyServerValidation(e, profileForm.setError, {
        knownFields: ['full_name', 'phone', 'date_of_birth'],
      })
      toast({
        title: 'Update Failed',
        description: getErrorMessage(e, 'Failed to update profile. Please try again.'),
        variant: 'destructive',
      })
    }
  }

  const handlePreferencesSubmit = async (data: UserPreferencesFormValues) => {
    preferencesForm.clearErrors()
    try {
      // The backend keeps unsent keys and `null` removes one, so an empty input must go out as `null`.
      await updatePreferences({
        property_type: selectedPropertyTypes.filter(isPropertyType),
        location_preference: selectedLocations,
        purpose: data.purpose ?? null,
        budget_min: data.budget_min ?? null,
        budget_max: data.budget_max ?? null,
        bedrooms_min: data.bedrooms_min ?? null,
        bedrooms_max: data.bedrooms_max ?? null,
        area_min: data.area_min ?? null,
        area_max: data.area_max ?? null,
        // An unset distance reads back as the backend default (5 km), so send it only when it was changed.
        max_distance_km: data.max_distance_km === (profile?.preferences?.max_distance_km ?? undefined) ? undefined : data.max_distance_km ?? null,
      }).unwrap()
      toast({ title: 'Preferences Updated', description: 'Your preferences have been saved successfully.' })
    } catch (e: unknown) {
      applyServerValidation(e, preferencesForm.setError)
      toast({
        title: 'Update Failed',
        description: getErrorMessage(e, 'Failed to update preferences. Please try again.'),
        variant: 'destructive',
      })
    }
  }

  const handleLocationUpdate = () => {
    if (!navigator.geolocation) {
      toast({
        title: 'Not Supported',
        description: 'Geolocation is not supported by your browser.',
        variant: 'destructive',
      })
      return
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        void updateLocation({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        })
          .unwrap()
          .then(() =>
            toast({ title: 'Location Updated', description: 'Your location has been updated successfully.' }),
          )
          .catch((e: unknown) =>
            toast({
              title: 'Update Failed',
              description: getErrorMessage(e, 'Failed to update location. Please try again.'),
              variant: 'destructive',
            }),
          )
      },
      () =>
        toast({
          title: 'Location Error',
          description: 'Unable to get your location. Please enable location services.',
          variant: 'destructive',
        }),
    )
  }

  const addLocation = (location: string) => {
    const trimmed = location.trim()
    if (trimmed && !selectedLocations.includes(trimmed)) {
      const next = [...selectedLocations, trimmed]
      setSelectedLocations(next)
      preferencesForm.setValue('location_preference', next, { shouldValidate: true })
    }
  }
  const removeLocation = (location: string) => {
    const next = selectedLocations.filter((l) => l !== location)
    setSelectedLocations(next)
    preferencesForm.setValue('location_preference', next, { shouldValidate: true })
  }
  const togglePropertyType = (type: string) => {
    setSelectedPropertyTypes((prev) => {
      const next = prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]
      preferencesForm.setValue('property_type', next, { shouldValidate: true })
      return next
    })
  }

  if (profileLoading) {
    return <LoadingState type="spinner" />
  }

  if (profileError) {
    return (
      <ErrorState
        title="Failed to load profile"
        error={profileError}
        onRetry={() => { void refetchProfile() }}
      />
    )
  }

  const displayName = profile?.full_name?.trim() || 'User'
  const initial = displayName.charAt(0).toUpperCase()

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <FadeContent container="#main-content" threshold={0} duration={600}>
        <div>
          <h1 className="text-3xl font-bold tracking-tight">User Profile</h1>
          <p className="text-muted-foreground">Manage your account settings and preferences</p>
        </div>
      </FadeContent>
      <Card>
        <CardContent className="pt-6">
          <div className="flex items-center space-x-4">
            <div className="w-20 h-20 bg-primary/10 rounded-full flex items-center justify-center">
              <span className="text-2xl font-bold text-primary">{initial}</span>
            </div>
            <div className="flex-1">
              <h2 className="text-2xl font-bold">{displayName}</h2>
              <div className="flex items-center gap-4 text-sm text-muted-foreground mt-1">
                {profile?.email && (
                  <div className="flex items-center gap-1">
                    <Mail className="h-4 w-4" />
                    {profile.email}
                  </div>
                )}
                {profile?.phone && (
                  <div className="flex items-center gap-1">
                    <Phone className="h-4 w-4" />
                    {profile.phone}
                  </div>
                )}
              </div>
              {assignedAgent && (
                <div className="mt-2">
                  <Badge variant="secondary">
                    Assigned Agent: {assignedAgent.name || '—'}
                  </Badge>
                </div>
              )}
              {assignedAgentError && !(isApiError(assignedAgentError) && assignedAgentError.status === 404) && (
                <p role="alert" className="mt-2 text-sm text-destructive">
                  Could not load the assigned agent. <button type="button" className="underline" onClick={() => { void refetchAssignedAgent() }}>Retry</button>
                </p>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
      <div
        role="tablist"
        className="inline-flex rounded-cohere-md border border-cohere-card-border bg-card/40 p-1 backdrop-blur-md gap-1"
      >
        {(['profile', 'preferences', 'location'] as const).map((tab) => (
          <button
            key={tab}
            role="tab"
            id={`${tab}-tab`}
            aria-selected={activeTab === tab}
            aria-controls={`${tab}-panel`}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 text-sm font-medium transition-colors rounded-cohere-sm ${
              activeTab === tab
                ? 'bg-accent/70 text-accent-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {tab === 'profile' ? 'Profile Information' : tab === 'preferences' ? 'Preferences' : 'Location Settings'}
          </button>
        ))}
      </div>
      {activeTab === 'profile' && (
        <div role="tabpanel" id="profile-panel" aria-labelledby="profile-tab">
          <ProfileTab
            profileForm={profileForm}
            email={profile?.email}
            onSubmit={(e) => {
              e.preventDefault()
              void profileForm.handleSubmit(handleProfileSubmit)(e)
            }}
            updating={updatingProfile}
          />
        </div>
      )}
      {activeTab === 'preferences' && (
        <div role="tabpanel" id="preferences-panel" aria-labelledby="preferences-tab">
          <PreferencesTab
            preferencesForm={preferencesForm}
            selectedPropertyTypes={selectedPropertyTypes}
            selectedLocations={selectedLocations}
            isPurpose={isPurpose}
            togglePropertyType={togglePropertyType}
            addLocation={addLocation}
            removeLocation={removeLocation}
            onSubmit={(e) => {
              e.preventDefault()
              void preferencesForm.handleSubmit(handlePreferencesSubmit)(e)
            }}
            updating={updatingPreferences}
          />
        </div>
      )}
      {activeTab === 'location' && (
        <div role="tabpanel" id="location-panel" aria-labelledby="location-tab">
          <LocationTab
            profile={profile}
            updatingLocation={updatingLocation}
            handleLocationUpdate={handleLocationUpdate}
            onUpdatePrivacy={handleUpdatePrivacy}
          />
        </div>
      )}
    </div>
  )
}

export default UserProfilePage
