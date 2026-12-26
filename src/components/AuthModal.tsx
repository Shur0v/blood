import LocationSearchFeedback from './LocationSearchFeedback';
import { refreshPublicNetwork } from './usePublicNetwork';
import { locationLabel, locationContextLabel } from '@/src/lib/locationSettings';
import useLocationSuggestions from './useLocationSuggestions';
import LocationCountrySelect from './LocationCountrySelect';
import { locationCountry, sameLocationParent } from '@/src/lib/locationCountry';
import useViewerGeo from './useViewerGeo';
import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X, Mail, ArrowRight, ShieldCheck, User, MapPin, ChevronDown, CheckCircle2, CalendarDays } from "lucide-react";
import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  validatePhoneNumberLength,
  type CountryCode,
} from "libphonenumber-js/min";
import WheelDatePickerModal from "@/src/components/WheelDatePickerModal";

interface AuthModalProps {
  initialMode?: "register" | "login";
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: { id: string; name: string; email: string; role: string }) => void;
}

interface LocationSuggestion {
  city: string;
  country: string;
  formatted_location: string;
  latitude: number;
  longitude: number;
  provider_place_id: string;
  token: string;
  registrationArea?: { name: string; placeId: string };
  state?: string;
  district?: string;
}

interface CountryOption {
  code: CountryCode;
  name: string;
  dialCode: string;
}

const COUNTRY_NAMES = new Intl.DisplayNames(["en"], { type: "region" });
const COUNTRY_OPTIONS: CountryOption[] = getCountries()
  .map((code) => ({
    code,
    name: COUNTRY_NAMES.of(code) ?? code,
    dialCode: `+${getCountryCallingCode(code)}`,
  }))
  .sort((a, b) => a.name.localeCompare(b.name));

const EMPTY_PHONE = { countryName: "", countryCode: "", dialCode: "", localPhoneNumber: "", fullPhoneNumber: "" };

function phoneForCountry(country: CountryOption) {
  return { ...EMPTY_PHONE, countryName: country.name, countryCode: country.code, dialCode: country.dialCode };
}

export default function AuthModal({ isOpen, onClose, onSuccess, initialMode="register" }: AuthModalProps) {
  const [step, setStep] = useState<"register" | "otp" | "mobile-otp">("register");
  const [verifiedEmailCode, setVerifiedEmailCode] = useState('');
  const [authMode, setAuthMode] = useState<"register" | "login">(initialMode);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [accountNotice,setAccountNotice]=useState("");
  const [accountIssue, setAccountIssue] = useState("");
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    bloodGroup: "",
    dateOfBirth: "",
  });
  const [phoneData, setPhoneData] = useState(EMPTY_PHONE);
  const [phoneCountryEdited, setPhoneCountryEdited] = useState(false);
  const [phoneError, setPhoneError] = useState("");
  const [countrySearch, setCountrySearch] = useState("");
  const [isCountryDropdownOpen, setIsCountryDropdownOpen] = useState(false);
  const [locationInput, setLocationInput] = useState("");
  const [selectedLocations, setSelectedLocations] = useState<LocationSuggestion[]>([]);
  const locationLookup = useLocationSuggestions(locationInput, isOpen && authMode === 'register');
  const locationSuggestions = locationLookup.suggestions;
  const isFetchingLocations = locationLookup.loading;
  const [locationLookupError, setLocationLookupError] = useState("");
  const [isDobPickerOpen, setIsDobPickerOpen] = useState(false);

  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const choosingPhone = isOpen && authMode === 'register' && step === 'register';
  const { country: viewerCountry } = useViewerGeo(choosingPhone);
  const suggestedCountryCode = locationCountry(viewerCountry)?.code.toUpperCase();

  useEffect(() => {
    if (isOpen && step === 'mobile-otp') document.getElementById('otp-0')?.focus();
    if (!isOpen && step === 'mobile-otp') {
      setVerifiedEmailCode('');
      setOtp(['', '', '', '', '', '']);
      setStep('register');
    }
  }, [isOpen, step]);

  useEffect(() => {
    if (!choosingPhone || phoneCountryEdited || !suggestedCountryCode) return;
    const country = COUNTRY_OPTIONS.find(option => option.code === suggestedCountryCode);
    if (country) setPhoneData(current => current.countryCode ? current : phoneForCountry(country));
  }, [choosingPhone, phoneCountryEdited, suggestedCountryCode]);

  function clearPhoneCountry() {
    setPhoneCountryEdited(true);
    setPhoneData(EMPTY_PHONE);
    setPhoneError("");
    setCountrySearch("");
    setIsCountryDropdownOpen(true);
  }

  const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
  const MAX_CITIES = 5;
  const currentYear = new Date().getFullYear();
  const maxDobDate = new Date();
  maxDobDate.setFullYear(maxDobDate.getFullYear() - 18);
  const minDobDate = new Date(currentYear - 100, 0, 1);
  const selectingPrimary = selectedLocations.length === 0;
  const chooseLocation = (item: typeof locationSuggestions[number]) => {
    setLocationInput('');
    locationLookup.clear();
    setLocationLookupError('');
    const existingIndex = selectedLocations.findIndex(location => sameLocationParent(location, item));
    if (existingIndex >= 0) {
      if (window.confirm('Replace the selected location for ' + item.city + '?')) {
        setSelectedLocations(previous => previous.map((location, index) => index === existingIndex ? item : location));
      }
    } else if (selectedLocations.length >= MAX_CITIES) {
      setErrorMsg('Maximum ' + MAX_CITIES + ' cities allowed.');
    } else {
      setSelectedLocations(previous => [...previous, item]);
    }
  };
  const minCharsReached = locationInput.trim().length >= 2;
  const normalizedCountrySearch = countrySearch.trim().toLowerCase();
  const filteredCountryOptions = COUNTRY_OPTIONS.filter((item) => {
    if (!normalizedCountrySearch) {
      return true;
    }
    return (
      item.name.toLowerCase().includes(normalizedCountrySearch) ||
      item.code.toLowerCase().includes(normalizedCountrySearch) ||
      item.dialCode.includes(normalizedCountrySearch)
    );
  });

  const validatePhoneForCountry = (nextLocalNumber: string, countryCode: string, dialCode: string) => {
    const digits = nextLocalNumber.replace(/\D/g, "");
    if (!countryCode || !dialCode) {
      return { valid: false, error: "Please select a country first.", fullNumber: "" };
    }
    if (!digits) {
      return { valid: false, error: "Please enter your local phone number.", fullNumber: "" };
    }
    if (digits.startsWith("0")) {
      return { valid: false, error: "Enter local number without leading 0.", fullNumber: "" };
    }

    const fullNumber = `${dialCode}${digits}`;
    const lengthReason = validatePhoneNumberLength(fullNumber, countryCode as CountryCode);
    if (lengthReason === "TOO_SHORT") {
      return { valid: false, error: "Phone number is too short for selected country.", fullNumber: "" };
    }
    if (lengthReason === "TOO_LONG") {
      return { valid: false, error: "Phone number is too long for selected country.", fullNumber: "" };
    }
    if (lengthReason === "INVALID_LENGTH") {
      return { valid: false, error: "Phone number length is invalid for selected country.", fullNumber: "" };
    }

    const parsed = parsePhoneNumberFromString(fullNumber, countryCode as CountryCode);
    if (!parsed || !parsed.isValid()) {
      return { valid: false, error: "Invalid phone format for selected country.", fullNumber: "" };
    }
    if (parsed.country && parsed.country !== countryCode) {
      return { valid: false, error: "Phone number does not match selected country.", fullNumber: "" };
    }

    return { valid: true, error: "", fullNumber: parsed.number };
  };

  const isPhoneValid =
    Boolean(phoneData.countryCode) &&
    Boolean(phoneData.localPhoneNumber) &&
    Boolean(phoneData.fullPhoneNumber) &&
    !phoneError;

  const getDeviceFingerprint = () => {
    if (typeof window === "undefined") return "";
    const key = "bloodnet_device_fp";
    const existing = window.localStorage.getItem(key);
    if (existing) return existing;
    const generated = `${navigator.userAgent}|${navigator.language}|${screen.width}x${screen.height}|${Intl.DateTimeFormat().resolvedOptions().timeZone}|${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(key, generated);
    return generated;
  };

  const isRegisterSubmitDisabled =
    authMode === "register" &&
    (!formData.name || !formData.email || !formData.bloodGroup || !formData.dateOfBirth || selectedLocations.length === 0 || !isPhoneValid);

  const formatDobLabel = (dob: string) => {
    if (!dob) return "";
    const parsed = new Date(dob);
    if (Number.isNaN(parsed.getTime())) return "";
    return parsed.toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authMode === "register" && !formData.bloodGroup) {
      setErrorMsg("Please select a blood group.");
      return;
    }
    if (authMode === "register" && selectedLocations.length === 0) {
      setErrorMsg("Please select at least one city from the suggestion list.");
      return;
    }
    if (authMode === "register" && !isPhoneValid) {
      setErrorMsg(phoneError || "Please provide a valid local phone number.");
      return;
    }

    setIsLoading(true);
    setErrorMsg("");
    setAccountIssue("");

    try {
      const res = await fetch("/api/auth/otp/request", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: formData.email, mode: authMode, ...(authMode === 'register' && { mobile: phoneData.fullPhoneNumber }), deviceFingerprint: getDeviceFingerprint() })
      });
      const data = await res.json();

      if (!res.ok) {
        setErrorMsg(data.error || data.message || "Failed to send OTP email.");
        setAccountIssue(data.code || "");
        return;
      }

      setAccountNotice(authMode==='register'&&data.existingAccount?data.message:"");
      if(data.existingAccount)setAuthMode("login");
      setOtp(["", "", "", "", "", ""]);
      setStep("otp");
    } catch (err) {
      setErrorMsg("System connection error. Please verify status.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleOtpChange = (index: number, rawValue: string) => {
    const value = rawValue.replace(/\D/g, "").slice(0, 1);
    const newOtp = [...otp];
    newOtp[index] = value;
    setOtp(newOtp);

    if (value && index < 5) {
      const nextInput = document.getElementById(`otp-${index + 1}`);
      nextInput?.focus();
    }
  };

  const handleOtpPaste = (index: number, event: React.ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "");
    if (!pasted) return;

    const updated = [...otp];
    for (let i = 0; i < pasted.length && index + i < updated.length; i += 1) {
      updated[index + i] = pasted[i];
    }
    setOtp(updated);

    const nextIndex = Math.min(index + pasted.length, updated.length - 1);
    const target = document.getElementById(`otp-${nextIndex}`);
    target?.focus();
  };

  const handleVerify = async (resendMobileCode = false) => {
    const verifyingMobile = step === 'mobile-otp';
    const fullOtp = otp.join("");
    if (!resendMobileCode && fullOtp.length < 6) {
      setErrorMsg("Please enter the complete 6-digit OTP.");
      return;
    }

    setIsLoading(true);
    setErrorMsg("");
    setAccountIssue("");

    try {
      const payload = {
        email: formData.email,
        mode: authMode,
        otp: verifyingMobile ? verifiedEmailCode : fullOtp,
        ...(verifyingMobile && !resendMobileCode && { mobileOtp: fullOtp }),
        deviceFingerprint: getDeviceFingerprint(),
        ...(authMode === "register" && selectedLocations.length > 0 && {
          name: formData.name,
          dateOfBirth: new Date(formData.dateOfBirth).toISOString(),
          bloodGroup: formData.bloodGroup,
          mobile: phoneData.fullPhoneNumber,
          phone: {
            country_name: phoneData.countryName,
            country_code: phoneData.countryCode,
            dial_code: phoneData.dialCode,
            local_phone_number: phoneData.localPhoneNumber,
            full_phone_number: phoneData.fullPhoneNumber,
          },
          locations: selectedLocations,
        })
      };

      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      const data = await res.json();

      if (!res.ok) {
        setErrorMsg(data.error || data.message || "Invalid or expired OTP code.");
        setAccountIssue(data.code || "");
        if (data.code === 'LOCATION_RESELECT_REQUIRED') setSelectedLocations([]);
        if (['EMAIL_ALREADY_REGISTERED', 'PHONE_ALREADY_REGISTERED', 'ACCOUNT_NOT_FOUND', 'LOCATION_RESELECT_REQUIRED'].includes(data.code)) {
          setStep('register');
          setOtp(["", "", "", "", "", ""]);
          setVerifiedEmailCode('');
        }
        return;
      }

      if (data.code === 'MOBILE_OTP_REQUIRED') {
        if (!verifyingMobile) setVerifiedEmailCode(fullOtp);
        setStep('mobile-otp');
        setOtp(['', '', '', '', '', '']);
        setAccountNotice(data.message);
        return;
      }

      if (authMode === 'register') refreshPublicNetwork();
      setVerifiedEmailCode('');
      onSuccess(data.user);
      onClose();
    } catch (err) {
      setErrorMsg("System error verifying OTP.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-950/45 backdrop-blur-sm"
          />

          <motion.div
            initial={{ scale: 0.9, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.9, opacity: 0, y: 20 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="auth-title"
            className="auth-panel relative flex max-h-[calc(100dvh-1.5rem)] w-full max-w-md flex-col overflow-hidden rounded-[24px] border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-[28px] sm:p-8"
          >
            <button
              onClick={onClose}
              type="button"
              aria-label="Close authentication dialog"
              className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 sm:right-4 sm:top-4"
            >
              <X className="h-5 w-5 sm:h-6 sm:w-6" />
            </button>

            <div className="mb-4 shrink-0 text-center sm:mb-5">
              <div className="mx-auto mb-4 flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-2xl bg-primary/20 text-primary">
                <ShieldCheck className="h-7 w-7 sm:h-8 sm:w-8" />
              </div>
              <h2 id="auth-title" className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                {step === "register" ? (authMode === "register" ? "Join BloodNet" : "Login to BloodNet") : step === 'mobile-otp' ? 'Verify your mobile number' : "Verify Identity"}
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                {step === "register"
                  ? authMode === "register" ? "Create your life-saver profile in seconds." : "Use your email to receive login OTP."
                  : step === 'mobile-otp' ? `Email verified. Use the SMS code for the number ending in ${phoneData.fullPhoneNumber.slice(-4)}.` : "We've sent a 6-digit code to your email."}
              </p>

              <AnimatePresence>
                {errorMsg && (
                  <motion.div
                    initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                    role="alert"
                    className="mt-4 p-3 rounded-xl bg-red-50 border border-red-500/30 text-red-700 text-sm font-medium"
                  >
                    {errorMsg}
                    {['EMAIL_ALREADY_REGISTERED', 'PHONE_ALREADY_REGISTERED', 'ACCOUNT_NOT_FOUND'].includes(accountIssue) && <button type="button" className="mt-2 block font-semibold underline underline-offset-4" onClick={() => {
                      setAuthMode(accountIssue === 'ACCOUNT_NOT_FOUND' ? 'register' : 'login');
                      setStep('register');
                      setOtp(["", "", "", "", "", ""]);
                      setErrorMsg('');
                      setAccountIssue('');
                    }}>{accountIssue === 'ACCOUNT_NOT_FOUND' ? 'Create an account' : 'Log in instead'}</button>}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="scrollbar-hidden min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 pb-1 pt-2">
              {step === "register" ? (
                <form onSubmit={handleRequestOtp} noValidate className="space-y-4 pb-0">
                {authMode === "register" && (
                  <div className="space-y-2">
                    <label htmlFor="auth-name" className="text-xs font-semibold tracking-wide text-slate-600">Full Name</label>
                    <div className="relative">
                      <User className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
                      <input
                        required
                        id="auth-name"
                        autoComplete="name"
                        type="text"
                        placeholder="John Doe"
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-4 pl-12 pr-4 text-slate-900 placeholder:text-slate-500 focus:border-primary/50 focus:outline-none focus:ring-1 focus:ring-primary/50"
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      />
                    </div>
                  </div>
                )}

                {authMode === "register" && (
                  <div className="space-y-2">
                    <label className="text-xs font-semibold tracking-wide text-slate-600">Date of Birth</label>
                    <button
                      type="button"
                      onClick={() => setIsDobPickerOpen(true)}
                      className={`relative w-full rounded-2xl border bg-slate-50 py-4 pl-12 pr-4 text-left transition focus:outline-none focus:ring-1 ${
                        formData.dateOfBirth
                          ? "border-emerald-400/60 text-slate-900 ring-1 ring-emerald-400/40"
                          : "border-slate-200 text-slate-600 focus:border-primary/50 focus:ring-primary/50"
                      }`}
                    >
                      <CalendarDays className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
                      {formData.dateOfBirth ? formatDobLabel(formData.dateOfBirth) : "Select your date of birth"}
                    </button>
                  </div>
                )}

                <div className="space-y-2">
                  <label htmlFor="auth-email" className="text-xs font-semibold tracking-wide text-slate-600">Email Address</label>
                  <div className="relative">
                    <Mail className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
                    <input
                      required
                      id="auth-email"
                      autoComplete="email"
                      type="email"
                      placeholder="name@example.com"
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-4 pl-12 pr-4 text-slate-900 placeholder:text-slate-500 focus:border-primary/50 focus:outline-none focus:ring-1 focus:ring-primary/50"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    />
                  </div>
                </div>

                {authMode === "register" && (
                  <>
                    <div className="space-y-2">
                      <label htmlFor="auth-city" className="text-xs font-semibold tracking-wide text-slate-600">{selectingPrimary ? "Primary location" : "Additional service city"}</label>
                      <div className="relative">
                        <MapPin className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
                        <input
                          type="text"
                          id="auth-city"
                          role="combobox" aria-autocomplete="list" aria-expanded={locationSuggestions.length > 0}
                          aria-controls={locationLookup.listId} aria-activedescendant={locationLookup.activeIndex >= 0 ? `${locationLookup.listId}-${locationLookup.activeIndex}` : undefined}
                          onKeyDown={event => locationLookup.handleKeyDown(event, chooseLocation)}
                          placeholder={selectingPrimary ? "Search your primary location" : "Search your city"}
                          value={locationInput}
                          onChange={(e) => {
                            locationLookup.clear();
                            setLocationInput(e.target.value);
                          }}
                          className={`w-full rounded-2xl border bg-slate-50 py-4 pl-12 pr-20 text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-1 ${
                            selectedLocations.length > 0
                              ? "border-emerald-400/60 ring-emerald-400/40"
                              : "border-slate-200 focus:border-primary/50 focus:ring-primary/50"
                          }`}
                        />
                        {isFetchingLocations ? (
                          <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-500">Loading...</span>
                        ) : null}
                      </div>
                      {selectedLocations.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {selectedLocations.map((item) => (
                            <span key={item.provider_place_id} className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
                              {item.registrationArea ? item.registrationArea.name + ", " : ""}{item.city}, {item.country}
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedLocations((prev) => prev.filter((loc) => loc.provider_place_id !== item.provider_place_id));
                                }}
                                className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-emerald-200"
                                aria-label={`Remove ${item.city}`}
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                      <p className="text-[10px] font-semibold text-slate-600">
                        Selected {selectedLocations.length}/{MAX_CITIES} cities
                      </p>
                      {locationLookup.requiresCountry && <LocationCountrySelect value={locationLookup.countryChoice} onChange={locationLookup.setCountryChoice} />}
                      <LocationSearchFeedback lookup={locationLookup} />
                      {locationLookupError && (
                        <p className="text-xs font-semibold text-amber-800">{locationLookupError}</p>
                      )}

                      {minCharsReached && locationSuggestions.length > 0 && (
                        <div id={locationLookup.listId} role="listbox" aria-label="Signup location suggestions" className="rounded-2xl border border-slate-200 bg-white backdrop-blur-2xl p-2 max-h-48 overflow-y-auto scrollbar-hidden">
                          {locationSuggestions.map((item, index) => (
                            <button
                              key={item.registrationArea?.placeId || item.provider_place_id}
                              id={`${locationLookup.listId}-${index}`} role="option" aria-selected={index === locationLookup.activeIndex}
                              type="button"
                              onClick={() => chooseLocation(item)}
                              className="w-full text-left rounded-xl px-3 py-2.5 transition bg-transparent hover:bg-slate-100 aria-selected:bg-rose-50"
                            >
                              <p className="text-sm font-semibold text-slate-900">{locationLabel(item, locationLookup.settings.countryInLabel)}</p>
                              <p className="text-xs text-slate-600">{locationContextLabel(item)}{item.corrected ? ' · Suggested spelling' : ''}</p>
                            </button>
                          ))}
                        </div>
                      )}

                      {minCharsReached && !isFetchingLocations && locationSuggestions.length === 0 && (
                        <p className="text-xs font-medium text-slate-500">{selectingPrimary ? "No matches found. Try searching for your city." : "No city matches found."}</p>
                      )}
                    </div>

                    <div className="space-y-4">
                      <div className="space-y-2 relative">
                        <label className="text-xs font-semibold tracking-wide text-slate-600">Blood Group</label>
                        <div className="relative">
                          <button
                            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                            type="button"
                            aria-label="Blood group"
                            aria-expanded={isDropdownOpen}
                            className={`w-full cursor-pointer flex justify-between items-center rounded-2xl border border-slate-200 bg-slate-50 py-4 px-4 text-sm ${!formData.bloodGroup ? "text-slate-600" : "text-slate-900 font-medium"}`}
                          >
                            {formData.bloodGroup || "Select"}
                            <ChevronDown className={`h-4 w-4 text-slate-500 transition-transform ${isDropdownOpen ? "rotate-180" : ""}`} />
                          </button>

                          <AnimatePresence>
                            {isDropdownOpen && (
                              <>
                                <div className="fixed inset-0 z-40" onClick={() => setIsDropdownOpen(false)} />
                                <motion.div
                                  initial={{ opacity: 0, y: -10 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  exit={{ opacity: 0, y: -10 }}
                                  className="relative w-full mt-2 z-50 rounded-2xl border border-slate-200 bg-white backdrop-blur-2xl p-2 shadow-2xl max-h-48 overflow-y-auto scrollbar-hidden"
                                >
                                  {BLOOD_GROUPS.map((bg) => (
                                    <button type="button"
                                      key={bg}
                                      onClick={() => {
                                        setFormData({ ...formData, bloodGroup: bg });
                                        setIsDropdownOpen(false);
                                      }}
                                      className={`w-full text-left cursor-pointer rounded-xl px-4 py-3 text-sm font-bold transition-all ${formData.bloodGroup === bg
                                        ? "bg-primary border border-primary/50 text-white"
                                        : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                                        }`}
                                    >
                                      {bg}
                                    </button>
                                  ))}
                                </motion.div>
                              </>
                            )}
                          </AnimatePresence>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label className="text-xs font-semibold tracking-wide text-slate-600">Phone Number</label>
                        <div className="space-y-2">
                          <div className="relative">
                            <div className="flex items-center gap-2">
                            <button
                              type="button"
                              aria-label="Phone country"
                              aria-expanded={isCountryDropdownOpen}
                              onClick={() => setIsCountryDropdownOpen((prev) => !prev)}
                              onKeyDown={event => {
                                if (phoneData.countryCode && ['Backspace', 'Delete', '\\'].includes(event.key)) {
                                  event.preventDefault();
                                  clearPhoneCountry();
                                }
                              }}
                              className={`w-full flex items-center justify-between rounded-2xl border bg-slate-50 px-4 py-4 text-sm transition ${
                                phoneData.countryCode
                                  ? "border-emerald-400/60 text-slate-900 ring-1 ring-emerald-400/40"
                                  : "border-slate-200 text-slate-600"
                              }`}
                            >
                              <span className="truncate">
                                {phoneData.countryCode
                                  ? `${phoneData.countryName} (${phoneData.dialCode})`
                                  : "Select country"}
                              </span>
                              <ChevronDown className={`h-4 w-4 text-slate-600 transition-transform ${isCountryDropdownOpen ? "rotate-180" : ""}`} />
                            </button>
                            {phoneData.countryCode && <button type="button" aria-label="Clear phone country"
                              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-slate-200 text-slate-600"
                              onClick={clearPhoneCountry}><X className="h-4 w-4" aria-hidden="true" /></button>}
                            </div>

                            <AnimatePresence>
                              {isCountryDropdownOpen && (
                                <>
                                  <div className="fixed inset-0 z-40" onClick={() => setIsCountryDropdownOpen(false)} />
                                  <motion.div
                                    initial={{ opacity: 0, y: -8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -8 }}
                                    className="relative z-50 mt-2 w-full rounded-2xl border border-slate-200 bg-white p-2 backdrop-blur-2xl shadow-2xl"
                                  >
                                    <input
                                      type="text"
                                      autoFocus
                                      placeholder="Search country..."
                                      className="mb-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus:border-primary/60 focus:outline-none focus:ring-1 focus:ring-primary/60"
                                      value={countrySearch}
                                      onChange={(e) => setCountrySearch(e.target.value)}
                                    />
                                    <div className="max-h-48 overflow-y-auto scrollbar-hidden">
                                      {filteredCountryOptions.map((country) => (
                                        <button
                                          key={country.code}
                                          type="button"
                                          onClick={() => {
                                            setPhoneCountryEdited(true);
                                            setPhoneData(phoneForCountry(country));
                                            setPhoneError("");
                                            setIsCountryDropdownOpen(false);
                                            setCountrySearch("");
                                          }}
                                          className="w-full rounded-xl px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-100 hover:text-slate-900"
                                        >
                                          {country.name} ({country.dialCode})
                                        </button>
                                      ))}
                                      {filteredCountryOptions.length === 0 && (
                                        <p className="px-3 py-2 text-xs text-slate-500">No country found.</p>
                                      )}
                                    </div>
                                  </motion.div>
                                </>
                              )}
                            </AnimatePresence>
                          </div>

                          {phoneData.countryCode && <div
                            className={`flex items-center rounded-2xl border bg-slate-50 ${
                              phoneError
                                ? "border-red-400/60 ring-1 ring-red-400/40"
                                : "border-slate-200 focus-within:border-primary/50 focus-within:ring-1 focus-within:ring-primary/50"
                            }`}
                          >
                            <span className="shrink-0 whitespace-nowrap pl-4 pr-3 text-sm font-semibold tabular-nums text-slate-700">
                              {phoneData.dialCode || "+--"}
                            </span>
                            <span className="mr-3 h-5 w-px shrink-0 bg-slate-200" />
                            <input
                              required
                              aria-label="Local phone number"
                              autoComplete="tel-national"
                              type="tel"
                              inputMode="numeric"
                              placeholder="Enter local number"
                              className="min-w-0 flex-1 bg-transparent py-4 pr-4 text-base text-slate-900 placeholder:text-slate-500 focus:outline-none"
                              value={phoneData.localPhoneNumber}
                              onKeyDown={event => {
                                if (!phoneData.localPhoneNumber && ['Backspace', '\\'].includes(event.key)) {
                                  event.preventDefault();
                                  clearPhoneCountry();
                                }
                              }}
                              onChange={(e) => {
                                const rawValue = e.target.value;
                                if (!phoneData.countryCode || !phoneData.dialCode) {
                                  setPhoneError("Please select a country first.");
                                  return;
                                }
                                if (rawValue.includes("+")) {
                                  setPhoneError("Enter local number only, without country code.");
                                  return;
                                }

                                const digitsOnly = rawValue.replace(/\D/g, "");
                                const result = validatePhoneForCountry(digitsOnly, phoneData.countryCode, phoneData.dialCode);
                                setPhoneData((prev) => ({
                                  ...prev,
                                  localPhoneNumber: digitsOnly,
                                  fullPhoneNumber: result.valid ? result.fullNumber : "",
                                }));
                                setPhoneError(result.error);
                              }}
                            />
                          </div>}
                          {phoneData.countryCode && phoneError && <p className="text-xs font-semibold text-red-700">{phoneError}</p>}
                          {!phoneError && isPhoneValid && (
                            <p className="text-xs font-semibold text-emerald-700">Number looks good</p>
                          )}
                        </div>
                      </div>
                    </div>
                  </>
                )}

                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  type="submit"
                  disabled={isLoading || isRegisterSubmitDisabled}
                  className="group mt-4 flex w-full items-center justify-center gap-3 rounded-2xl bg-gradient-to-r from-primary to-primary py-4 text-sm font-semibold uppercase tracking-wide text-white shadow-xl shadow-primary/20 transition-all hover:opacity-90 disabled:bg-none disabled:bg-slate-200 disabled:text-slate-600 disabled:shadow-none disabled:opacity-100"
                >
                  {isLoading ? "Processing..." : "Send OTP to Email"}
                  {!isLoading && <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />}
                </motion.button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode(authMode === "register" ? "login" : "register");
                    setErrorMsg("");
                    setAccountIssue("");
                    setSelectedLocations([]);
                    setLocationInput("");
                    locationLookup.clear();
                    setFormData((prev) => ({ ...prev, dateOfBirth: "" }));
                    setPhoneData(EMPTY_PHONE);
                    setPhoneCountryEdited(false);
                    setPhoneError("");
                    setCountrySearch("");
                    setIsCountryDropdownOpen(false);
                  }}
                  className="w-full text-xs font-bold text-slate-600 transition-colors hover:text-slate-900"
                >
                  {authMode === "register" ? "Already have an account? Login" : "Need a new account? Register"}
                </button>
                <a href="/claim-donor" className="block text-center text-xs font-bold text-rose-800 underline">Claim a campaign donor profile</a>
                </form>
              ) : (
                <div className="space-y-8 pb-4">
                {accountNotice&&<p role="status" className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm leading-6 text-blue-900">{accountNotice}</p>}
                <div className="grid grid-cols-6 gap-2 sm:gap-3">
                  {otp.map((digit, index) => (
                    <input
                      key={index}
                      id={`otp-${index}`}
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      aria-label={`Verification digit ${index + 1}`}
                      maxLength={1}
                      className="h-12 sm:h-14 min-w-0 w-full rounded-xl border border-slate-200 bg-slate-50 text-center text-lg sm:text-xl font-semibold text-slate-900 focus:border-primary/50 focus:outline-none focus:ring-1 focus:ring-primary/50"
                      value={digit}
                      onChange={(e) => handleOtpChange(index, e.target.value)}
                      onPaste={(e) => handleOtpPaste(index, e)}
                    />
                  ))}
                </div>

                <div className="space-y-4">
                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => void handleVerify()}
                    disabled={isLoading}
                    className="w-full rounded-2xl bg-gradient-to-r from-primary to-primary py-4 text-sm font-semibold uppercase tracking-wide text-white shadow-xl shadow-primary/20 transition-all hover:opacity-90 disabled:bg-none disabled:bg-slate-200 disabled:text-slate-600 disabled:shadow-none disabled:opacity-100"
                  >
                    {isLoading ? "Verifying..." : step === 'mobile-otp' ? 'Verify mobile & finish registration' : "Verify & Login"}
                  </motion.button>
                  {step === 'mobile-otp' && <button type="button" disabled={isLoading} onClick={() => void handleVerify(true)}
                    className="w-full text-xs font-bold text-slate-600 transition-colors hover:text-slate-900 disabled:opacity-50">Resend mobile code</button>}
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => { setStep('register'); setVerifiedEmailCode(''); setAccountNotice(''); setErrorMsg(''); }}
                    className="w-full text-xs font-bold text-slate-600 transition-colors hover:text-slate-900"
                  >
                    {step === 'mobile-otp' ? 'Change registration details' : 'Change email address?'}
                  </button>
                </div>
                </div>
              )}
            </div>

            <WheelDatePickerModal
              isOpen={isDobPickerOpen}
              onClose={() => setIsDobPickerOpen(false)}
              onConfirm={(value) => {
                setFormData((prev) => ({ ...prev, dateOfBirth: value }));
                setErrorMsg("");
              }}
              initialDate={formData.dateOfBirth}
              title="Select Date of Birth"
              subtitle="Use arrows and keep the selected value in the center row."
              confirmLabel="Confirm Date of Birth"
              minDate={minDobDate}
              maxDate={maxDobDate}
              theme="light"
            />
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
