export const RESTAURANT_DEFAULT_COORDS = {
  lat: 20.4703676,
  lng: 75.0202225,
} as const;

export const RESTAURANT_DEFAULT_IDENTITY = {
  id: 'savali-main',
  nameMr: 'हॉटेल सावली प्युअर व्हेज फॅमिली रेस्टॉरंट',
  nameEn: 'Hotel savali pure veg family restaurant',
  taglineMr: '१००% शुद्ध शाकाहारी कुटुंब रेस्टॉरंट • चाळीसगाव',
  taglineEn: '100% Pure Veg Family Restaurant • Takali Pr. Chalisgaon',
  address:
    'Nagai Mata towar, Bhadgaon road, Kharjai Naka Rd, Takali Pr. Chalisgaon, Maharashtra 424119',
  plusCode: 'F2CC+43 Takali Pr. Chalisgaon, Maharashtra',
  phone: '090110 15156',
  openingHours: 'Monday – Sunday: 10:30 AM – 11:30 PM',
  rating: 4.6,
  reviewCount: 193,
  priceRange: '₹200–400',
  latitude: RESTAURANT_DEFAULT_COORDS.lat,
  longitude: RESTAURANT_DEFAULT_COORDS.lng,
  geofenceRadiusMeters: 100,
  googleMapsDirectionsUrl:
    'https://www.google.com/maps/dir/?api=1&destination=20.4703676,75.0202225',
} as const;

const EARTH_RADIUS_METERS = 6371000;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Computes the great-circle distance in meters between two WGS84 coordinates.
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const radLat1 = toRadians(lat1);
  const radLat2 = toRadians(lat2);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const a =
    sinLat * sinLat +
    Math.cos(radLat1) * Math.cos(radLat2) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return EARTH_RADIUS_METERS * c;
}
