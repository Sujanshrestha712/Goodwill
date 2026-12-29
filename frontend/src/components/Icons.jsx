// One icon vocabulary for the whole app.
//
// This file began as four hand-drawn outline paths for contact details
// (phone/email/location/hours), for the reason written here originally:
// emoji are colour bitmaps supplied by the operating system, so the same
// glyph is a different picture on Windows, Android, iOS and every Samsung
// phone, none of them matching the brand, and they cannot take a colour from
// the surrounding text. A warning emoji stayed yellow inside a red error box.
//
// That reasoning applied to the other ~190 emoji across the app, so the set
// now covers all of them and is drawn from Lucide: outline SVGs of the same
// weight and grid as the four it replaces, inheriting currentColor and font
// size. Lucide is tree-shaken, so only the icons named below are bundled.
//
// PhoneIcon, MailIcon, LocationIcon and ClockIcon keep their names and their
// appearance, so Footer, Contact and Invoice did not have to change.
//
// Pages import MEANINGS from this file ("DeliveryIcon"), never Lucide names
// ("Truck"), so changing an icon everywhere is a change to this file alone.
import {
  AlarmClock, AlertTriangle, Award, Banknote, BedDouble,
  Bell, CalendarDays, Camera, Check, CheckCircle2, Clock, CreditCard, Handshake,
  Heart, Hourglass, Inbox, KeyRound, Landmark, LayoutDashboard, Leaf, Lock,
  Mail, Map, MapPin, Package, PackageOpen, PartyPopper, Pencil, Phone, Printer,
  ReceiptText, Shirt, ShoppingCart, Signature, Smartphone, Star,
  Timer, Trophy, Truck, Users, WashingMachine, Wind, Wrench, X, XCircle, Zap,
} from 'lucide-react';

// Shared defaults. `inline-block` plus the small negative baseline nudge let
// an icon sit correctly in a run of text ("<Icon /> Pickup overdue") without
// the caller wrapping the line in a flex container; `shrink-0` stops it being
// squashed when it IS in one. Callers that pass Tailwind sizing (w-4 h-4)
// still win, since a class beats the width/height attributes `size` sets.
//
// aria-hidden because every icon here sits beside the words it illustrates --
// a screen reader announcing "warning triangle" before text that already says
// "overdue" is noise. An icon used ALONE (an icon-only button) needs an
// aria-label on the button itself.
function styled(Base, name) {
  const Icon = ({ size = 16, strokeWidth = 1.8, className = '', ...rest }) => (
    <Base
      size={size}
      strokeWidth={strokeWidth}
      aria-hidden="true"
      className={`inline-block shrink-0 align-[-0.15em] ${className}`}
      {...rest}
    />
  );
  Icon.displayName = name;
  return Icon;
}

/* Contact details - the original four, unchanged in name and appearance */
export const PhoneIcon = styled(Phone, 'PhoneIcon');
export const MailIcon = styled(Mail, 'MailIcon');
export const LocationIcon = styled(MapPin, 'LocationIcon');
export const ClockIcon = styled(Clock, 'ClockIcon');

/* Status and feedback */
export const WarningIcon = styled(AlertTriangle, 'WarningIcon');       // was ⚠️
export const SuccessIcon = styled(CheckCircle2, 'SuccessIcon');        // was ✅
export const CheckIcon = styled(Check, 'CheckIcon');                   // was ✓
export const ErrorIcon = styled(XCircle, 'ErrorIcon');                 // was ❌
export const CloseIcon = styled(X, 'CloseIcon');                       // was ✕
export const CelebrateIcon = styled(PartyPopper, 'CelebrateIcon');     // was 🎉
export const PendingIcon = styled(Hourglass, 'PendingIcon');           // was ⏳
export const DueTodayIcon = styled(Bell, 'DueTodayIcon');              // was 🔔
export const DueSoonIcon = styled(AlarmClock, 'DueSoonIcon');          // was ⏰

/* Service and logistics */
export const QuickServiceIcon = styled(Zap, 'QuickServiceIcon');       // was ⚡
export const DeliveryIcon = styled(Truck, 'DeliveryIcon');             // was 🚚
export const PickupIcon = styled(PackageOpen, 'PickupIcon');           // was 📥
export const PackageIcon = styled(Package, 'PackageIcon');             // was 📦
export const MapIcon = styled(Map, 'MapIcon');                         // was 🗺️
export const DateIcon = styled(CalendarDays, 'DateIcon');              // was 🗓️ 📅
export const InProgressIcon = styled(WashingMachine, 'InProgressIcon');// was 🧺

/* Catalog and service types */
export const DryCleanIcon = styled(Shirt, 'DryCleanIcon');             // was 👔
export const WashFoldIcon = styled(WashingMachine, 'WashFoldIcon');    // was 🧺
export const SteamIronIcon = styled(Wind, 'SteamIronIcon');            // was ♨️
export const HouseholdIcon = styled(BedDouble, 'HouseholdIcon');       // was 🛏️

/* Money */
export const CashIcon = styled(Banknote, 'CashIcon');                  // was 💵 💰
export const BankIcon = styled(Landmark, 'BankIcon');                  // was 🏦
export const PaymentIcon = styled(CreditCard, 'PaymentIcon');          // was 💳
export const ReceiptIcon = styled(ReceiptText, 'ReceiptIcon');         // was 🧾

/* Identity */
export const SmsIcon = styled(Smartphone, 'SmsIcon');                  // was 📱
export const MemberIcon = styled(Award, 'MemberIcon');                 // was 🎖️
export const TrophyIcon = styled(Trophy, 'TrophyIcon');                // was 🏆
export const CustomersIcon = styled(Users, 'CustomersIcon');           // was 👥
export const KeyIcon = styled(KeyRound, 'KeyIcon');                    // was 🔑
export const SecureIcon = styled(Lock, 'SecureIcon');                  // was 🔒

/* Documents, capture and navigation chrome */
export const NotesIcon = styled(Pencil, 'NotesIcon');                  // was 📝
export const PhotoIcon = styled(Camera, 'PhotoIcon');                  // was 📸 📷
export const SignatureIcon = styled(Signature, 'SignatureIcon');       // was ✍️
export const PrintIcon = styled(Printer, 'PrintIcon');                 // was 🖨️
export const EditIcon = styled(Pencil, 'EditIcon');                    // was ✎
export const InboxIcon = styled(Inbox, 'InboxIcon');                   // was 📨
export const DashboardIcon = styled(LayoutDashboard, 'DashboardIcon'); // was 📊
export const CartIcon = styled(ShoppingCart, 'CartIcon');              // was 🛒
export const DevModeIcon = styled(Wrench, 'DevModeIcon');              // was 🔧

/* Brand values (About page, testimonials) */
export const EcoIcon = styled(Leaf, 'EcoIcon');                        // was 🌿
export const OnTimeIcon = styled(Timer, 'OnTimeIcon');                 // was ⏱️
export const HandshakeIcon = styled(Handshake, 'HandshakeIcon');       // was 🤝
export const HeartIcon = styled(Heart, 'HeartIcon');                   // was 💙 🧡
export const StarIcon = styled(Star, 'StarIcon');                      // was ★

// Deliberately NOT here: the ← and → in buttons and links. Those are plain
// typographic arrows, not colour-font emoji — they already render identically
// on every platform and take the text colour, which is the whole problem this
// file exists to solve. Swapping them for SVGs would be a styling preference,
// not a fix.

// A plain coloured dot. Replaces 🟢 / 🟣 (eSewa and Khalti, where the colour
// IS the brand cue and a generic icon would throw the signal away) and the ●
// characters in the route-map legend. A dot is what those always meant, so
// this draws one rather than borrowing a glyph that happens to look like one.
export function Dot({ className = '', size = 10 }) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={`inline-block shrink-0 rounded-full align-[-0.05em] ${className}`}
    />
  );
}
