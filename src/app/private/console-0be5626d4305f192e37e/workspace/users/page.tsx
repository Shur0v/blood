'use client';
import {useNotificationPage} from '@/src/components/NotificationFocus';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Table, TableRow, TableCell } from '@/src/admin-dashboard/components/common/Table';
import { Badge } from '@/src/admin-dashboard/components/common/Badge';
import { Modal } from '@/src/admin-dashboard/components/common/Modal';
import { Pagination } from '@/src/admin-dashboard/components/common/Pagination';
import AdminLoginEmails from '@/src/components/AdminLoginEmails';
import AdminPublicProfileAction,{PUBLIC_PROFILE_UPDATED} from '@/src/components/AdminPublicProfileAction';
import UnifiedDashboard from '@/src/components/UnifiedDashboard';
import { Search, Filter, Eye, Trash2, Shield, ShieldAlert, HeartPulse } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ADMIN_REGIONS, parseAdminRegion, type AdminRegion } from '@/src/lib/adminRegions';
import { CAMPAIGN_PORTAL } from '@/src/lib/campaignRegistration';
import { ADMIN_WORKSPACE } from '@/src/lib/adminNotifications';

interface DashboardUser {
  id: string;
  profileCode: string;
  name: string;
  avatar: string;
  bg: string;
  country: string;
  city: string;
  phone: string;
  email: string;
  campaignClaimPending?: boolean;
  campaignRegistered?: boolean;
  active: boolean;
  verified: 'Full' | 'Pending' | 'Unverified';
  lastDon: string;
  organYes: boolean;
  created: string;
  publicProfile:{isPublished:boolean;publicPath:string|null};
}

interface AdminProfileData {
  id: string;
  profileCode?: string;
  profileCodeNextChangeAt?: string | null;
  serviceCities?: Array<{id:string;city:string;country:string;formatted_location:string;remainingDays:number;canRemove:boolean}>;
  name: string;
  city: string;
  country: string;
  bloodGroup: string;
  verificationStatus: string;
  profileImageUrl?: string | null;
  healthData?: Record<string, unknown>;
  activeOrgans?: string[];
  isActiveDonor: boolean;
}

const PAGE_SIZE = 20;
const BLOOD_GROUPS = ['All Blood Groups', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

const mapVerificationStatus = (status: string): 'Full' | 'Pending' | 'Unverified' => {
  if (status === 'VERIFIED') return 'Full';
  if (status === 'PENDING') return 'Pending';
  return 'Unverified';
};

export default function AllUserList() {
  return <React.Suspense fallback={<p>Loading users…</p>}><ScopedUsers /></React.Suspense>;
}

function ScopedUsers() {
  const region = parseAdminRegion(useSearchParams().get('region'));
  if (!region) return <p role="alert">Invalid region.</p>;
  return <>{region !== 'global' && <div className="mb-4"><Link className="underline" href={ADMIN_WORKSPACE + '?region=' + region}>
    {ADMIN_REGIONS[region].label} Overview
  </Link><p>Registered accounts by profile country</p></div>}<UserList key={region} region={region} /></>;
}

function UserList({ region }: { region: AdminRegion }) {
 const notificationRequestSequence=React.useRef(0);
  useNotificationPage('User',page=>{setSearchQuery('');setBloodFilter('All Blood Groups');setCountryFilter('All Countries');setCurrentPage(page);});
  const [users, setUsers] = useState<DashboardUser[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [bloodFilter, setBloodFilter] = useState('All Blood Groups');
  const [countryFilter, setCountryFilter] = useState('All Countries');
  const [isLoading, setIsLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedProfile, setSelectedProfile] = useState<AdminProfileData | null>(null);
  const [isProfileLoading, setIsProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [publicationError,setPublicationError]=useState('');
  const profileRequest = React.useRef<AbortController | null>(null);
  useEffect(() => () => profileRequest.current?.abort(), []);

  const countryOptions = useMemo(() => {
    const set = new Set<string>(['All Countries']);
    for (const user of users) {
      if (user.country) set.add(user.country);
    }
    return Array.from(set);
  }, [users]);

  const fetchUsers = useCallback(async () => {
 const ticket=++notificationRequestSequence.current;
    setIsLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(currentPage),
        limit: String(PAGE_SIZE),
        region,
      });
      if (searchQuery.trim()) params.set('search', searchQuery.trim());
      if (region === 'global' && countryFilter !== 'All Countries') params.set('country', countryFilter);
      if (bloodFilter !== 'All Blood Groups') params.set('bloodGroup', bloodFilter);

      const res = await fetch(`/api/admin/users?${params.toString()}`, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      const payload = await res.json();
 if(ticket!==notificationRequestSequence.current)return;

      if (!res.ok || !payload.success) {
        setUsers([]);
        setTotalPages(1);
        setTotalItems(0);
        return;
      }

      const mapped: DashboardUser[] = payload.data
        .map((user: any) => ({
          id: user.id,
          name: user.name,
          profileCode: user.profile_code || '',
          avatar: (user.name?.[0] || 'U').toUpperCase(),
          bg: user.blood_group,
          country: user.location_country || 'Unknown',
          city: user.location_city || 'Unknown',
          phone: user.mobile || '-',
          email: user.email || '-',
          campaignClaimPending: user.campaignClaimPending === true,
          campaignRegistered: user.campaignRegistered === true,
          active: Boolean(user.is_active_donor),
          verified: mapVerificationStatus(user.verification_status),
          lastDon: user.last_donation_date ? new Date(user.last_donation_date).toLocaleDateString() : '',
          organYes: Boolean(user.hasActiveOrganPledge),
          created: new Date(user.created_at).toLocaleDateString(),
          publicProfile:user.publicProfile||{isPublished:false,publicPath:null},
        }));

      setUsers(mapped);
      setTotalPages(payload.pagination?.totalPages ?? 1);
      setTotalItems(payload.pagination?.total ?? 0);
    } catch (error) {
      setUsers([]);
      setTotalPages(1);
      setTotalItems(0);
    } finally {
      setIsLoading(false);
    }
  }, [bloodFilter, countryFilter, currentPage, searchQuery, region]);
  useEffect(()=>{const sync=()=>void fetchUsers();window.addEventListener(PUBLIC_PROFILE_UPDATED,sync);return()=>window.removeEventListener(PUBLIC_PROFILE_UPDATED,sync);},[fetchUsers]);

  useEffect(() => {
    void fetchUsers();
  }, [fetchUsers]);



  const openUserProfile = async (userId: string) => {
    profileRequest.current?.abort();
    const controller = new AbortController(); profileRequest.current = controller;
    setSelectedProfile(null); setProfileError('');
    setSelectedUserId(userId);
    setIsDetailOpen(true);
    setIsProfileLoading(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        signal: controller.signal,
      });
      const payload = await res.json();
      if (controller.signal.aborted) return;
      if (!res.ok || !payload.success) {
        setSelectedProfile(null);
        setProfileError(payload.message || 'Unable to load this profile.');
        return;
      }
      setSelectedProfile({
        id: payload.data.id,
        profileCode: payload.data.profileCode,
        profileCodeNextChangeAt: payload.data.profileCodeNextChangeAt,
        serviceCities: payload.data.serviceCities || [],
        name: payload.data.name,
        city: payload.data.city,
        country: payload.data.country,
        bloodGroup: payload.data.bloodGroup,
        verificationStatus: payload.data.verificationStatus,
        profileImageUrl: payload.data.profileImageUrl || null,
        healthData: payload.data.healthData || {},
        activeOrgans: payload.data.activeOrgans || [],
        isActiveDonor: Boolean(payload.data.isActiveDonor),
      });
    } catch (error) {
      if (!controller.signal.aborted) setProfileError('Unable to load this profile. Please retry.');
    } finally {
      if (!controller.signal.aborted) setIsProfileLoading(false);
    }
  };

  const deleteUser = async (userId: string) => {
    const confirmed = window.confirm('Are you sure you want to delete this user? This action cannot be undone.');
    if (!confirmed) return;
    const res = await fetch(`/api/admin/users/${userId}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    const payload = await res.json();
    if (!res.ok || !payload.success) {
      alert(payload.message || 'Failed to delete user.');
      return;
    }
    if (selectedUserId === userId) {
      setIsDetailOpen(false);
      setSelectedProfile(null);
      setSelectedUserId(null);
    }
    await fetchUsers();
  };

  const updateAdminDonorStatus = async (ready: boolean) => {
    if (!selectedUserId) return;
    const res = await fetch(`/api/admin/users/${selectedUserId}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActiveDonor: ready }),
    });
    const payload = await res.json();
    if (!res.ok || !payload.success) {
      return;
    }
    setSelectedProfile((prev) => (prev ? { ...prev, isActiveDonor: ready } : prev));
    setUsers((prev) => prev.map((u) => (u.id === selectedUserId ? { ...u, active: ready } : u)));
  };

  return (
    <div id="controls-users" className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300"><span id="controls-public-profile"/>
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold">All User Management</h2>
          <p className="text-sm text-gray-500 mt-1">Browse, filter, and manage all {totalItems.toLocaleString()} platform users.</p>
          <Link href={CAMPAIGN_PORTAL} className="mt-2 inline-block text-sm font-semibold text-primary underline">Campaign bulk registration</Link>
        </div>
      </div>

      <div className="bg-white dark:bg-[#1a1b23] p-4 rounded-2xl border border-gray-200 dark:border-gray-800 flex flex-wrap gap-4 items-center justify-between shadow-sm">
        <div className="flex-1 min-w-[250px] relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
          <input
            type="text"
            placeholder="Search by name, ID, city, email..."
            value={searchQuery}
            onChange={(e) => (setSearchQuery(e.target.value),setCurrentPage(1))}
            className="w-full bg-gray-50 dark:bg-[#0f1115] border border-gray-200 dark:border-gray-700 rounded-xl pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500"
          />
        </div>

        <div className="flex items-center gap-2">
          <select
            value={bloodFilter}
            onChange={(e) => (setBloodFilter(e.target.value),setCurrentPage(1))}
            className="bg-white dark:bg-[#0f1115] border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-2.5 text-sm font-medium text-gray-700 dark:text-gray-300"
          >
            {BLOOD_GROUPS.map((group) => (
              <option key={group}>{group}</option>
            ))}
          </select>
          {region === 'global' && <select
            value={countryFilter}
            onChange={(e) => (setCountryFilter(e.target.value),setCurrentPage(1))}
            className="hidden sm:block bg-white dark:bg-[#0f1115] border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-2.5 text-sm font-medium text-gray-700 dark:text-gray-300"
          >
            {countryOptions.map((country) => (
              <option key={country}>{country}</option>
            ))}
          </select>}
          <button className="flex items-center gap-2 bg-gray-100 dark:bg-gray-800 px-4 py-2.5 rounded-xl text-sm font-medium hover:bg-gray-200 dark:hover:bg-gray-700">
            <Filter size={16} /> More Filters
          </button>
        </div>
      </div>

      <div className="border border-gray-200 dark:border-gray-800 rounded-2xl overflow-hidden shadow-[0_8px_30px_rgba(0,0,0,0.04)] bg-white dark:bg-[#1a1b23]">
        {publicationError&&<p role="alert" className="mb-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-800">{publicationError}</p>}
        <Table headers={['User', 'Location', 'Contact Details', 'Status / Verification', 'Last Donated', 'Created', 'Actions']}>
          {users.map((user) => (
            <TableRow data-notification-pending={isLoading?'true':'false'} data-notification-target={'User:'+user.id} key={user.id}>
              <TableCell>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-red-100 dark:bg-red-500/20 text-red-600 font-bold flex items-center justify-center shrink-0 border border-red-200 dark:border-red-500/30">
                    {user.avatar}
                  </div>
                  <div>
                    <h4 className="font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                      {user.name}
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-500 text-white leading-none">{user.bg}</span>
                    </h4>
                    <p className="mt-1 text-xs text-gray-500">Patient ID <span className="font-mono font-semibold tracking-wider text-rose-600 dark:text-rose-300">{user.profileCode || 'Pending'}</span></p><p className="mt-0.5 text-[10px] text-gray-400">{user.id.slice(0, 8)}</p>
                  </div>
                </div>
              </TableCell>
              <TableCell>
                <p className="font-medium">{user.city}</p>
                <p className="text-xs text-gray-500">{user.country}</p>
              </TableCell>
              <TableCell>
                <p className="text-sm">{user.phone}</p>
                <p className="text-xs text-gray-500">{user.campaignClaimPending ? 'Campaign · Awaiting account claim' : user.email}</p>
                {user.campaignRegistered && !user.campaignClaimPending && <p className="text-xs text-gray-500">Campaign · Account claimed</p>}
              </TableCell>
              <TableCell>
                <div className="flex flex-col gap-1.5 items-start">
                  <Badge type={user.active ? 'success' : 'default'}>{user.active ? 'Active Donor' : 'Inactive'}</Badge>
                  {user.verified === 'Full' && <Badge type="success"><Shield size={10} className="mr-1 inline" /> Full Eval</Badge>}
                  {user.verified === 'Pending' && <Badge type="warning"><ShieldAlert size={10} className="mr-1 inline" /> Pending</Badge>}
                  {user.verified === 'Unverified' && <Badge type="danger">Unverified</Badge>}
                </div>
              </TableCell>
              <TableCell>
                <p className="text-sm min-h-5">{user.lastDon}</p>
                {user.organYes && <Badge type="info" className="mt-1"><HeartPulse size={10} className="mr-1 inline" /> Organ Registry</Badge>}
              </TableCell>
              <TableCell className="text-gray-500 text-xs">{user.created}</TableCell>
              <TableCell>
                <div className="flex min-w-max items-center gap-1">
                  <AdminPublicProfileAction userId={user.id} name={user.name} active={user.active} isPublished={user.publicProfile.isPublished} publicPath={user.publicProfile.publicPath} onChanged={()=>{setPublicationError('');void fetchUsers();}} onError={setPublicationError}/>
                  <button
                    onClick={() => void openUserProfile(user.id)}
                    className="p-2 rounded-lg text-blue-500 hover:bg-blue-500/10 transition"
                    title="View Profile"
                  >
                    <Eye size={16} />
                  </button>
                  <button
                    onClick={() => void deleteUser(user.id)}
                    className="p-2 rounded-lg text-red-500 hover:bg-red-500/10 transition"
                    title="Delete User"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </Table>
        {!isLoading && users.length === 0 && (
          <div className="px-6 py-8 text-sm font-semibold text-gray-500">No users found for the current search.</div>
        )}
        {isLoading && (
          <div className="px-6 py-8 text-sm font-semibold text-gray-500">Loading users...</div>
        )}
        <Pagination currentPage={currentPage} totalPages={totalPages} totalItems={totalItems} pageSize={PAGE_SIZE} onPageChange={setCurrentPage} />
      </div>

      <Modal
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        title="User Profile Detail"
        maxWidth="max-w-[95vw]"
        footer={
          <>
            <button
              onClick={() => setIsDetailOpen(false)}
              className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg font-medium"
            >
              Close
            </button>
            {selectedUserId && (
              <button
                onClick={() => void deleteUser(selectedUserId)}
                className="px-4 py-2 bg-red-50 text-red-600 border border-red-200 rounded-lg font-medium"
              >
                Delete User
              </button>
            )}
          </>
        }
      >
        {isProfileLoading && <div className="py-8 text-sm text-gray-500">Loading user profile...</div>}
        {profileError && <div role="alert" className="py-8 text-sm text-rose-700">{profileError} <button type="button" className="underline" onClick={()=>selectedUserId&&void openUserProfile(selectedUserId)}>Retry</button></div>}
        {!isProfileLoading && selectedProfile && selectedUserId && (
          <div className="rounded-3xl bg-white p-2">
            <AdminLoginEmails key={'emails-'+selectedUserId} userId={selectedUserId} onChanged={email=>{setUsers(previous=>previous.map(user=>user.id===selectedUserId?{...user,email}:user));}}/>
            <UnifiedDashboard
              key={selectedUserId}
              isReady={selectedProfile.isActiveDonor}
              onToggleReady={(ready) => void updateAdminDonorStatus(ready)}
              mode="admin"
              targetUserId={selectedUserId}
              profile={{
                id: selectedProfile.id,
                profileCode: selectedProfile.profileCode,
                profileCodeNextChangeAt: selectedProfile.profileCodeNextChangeAt,
                serviceCities: selectedProfile.serviceCities,
                name: selectedProfile.name,
                city: selectedProfile.city,
                country: selectedProfile.country,
                bloodGroup: selectedProfile.bloodGroup,
                verificationStatus: selectedProfile.verificationStatus,
                profileImageUrl: selectedProfile.profileImageUrl,
                healthData: selectedProfile.healthData || {},
                activeOrgans: selectedProfile.activeOrgans || [],
              }}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
