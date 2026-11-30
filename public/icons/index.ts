import {
  AltArrowDown as ArrowDownIcon,
  ArrowLeft as ArrowLeftIcon,
  LinkRoundAngle as BondedIcon,
  GraphUp as BondingCurveIcon,
  Copy as CopyIcon,
  UserCircle as CreatorIcon,
  DoubleAltArrowLeft as DoubleAltArrowLeftIcon,
  DoubleAltArrowRight as DoubleAltArrowRightIcon,
  Fire as FeaturedIcon,
  GalleryAdd as GalleryAddIcon,
  GasStation as GasIcon,
  Gift as GiftIcon,
  Global as GlobalIcon,
  Rocket as LaunchIcon,
  Chart2 as MarketCapIcon,
  Stars as NewFilterIcon,
  Ranking as RankingIcon,
  MinimalisticMagnifer as SearchIcon,
  Share as ShareIcon,
  Star as StarFilledIcon,
  Star as StarIcon,
  TransferHorizontal as SwapIcon,
  VerifiedCheck as VerifiedIcon,
  Global as WebsiteIcon,
  Widget2 as WidgetIcon,
} from "@solar-icons/react-perf/BoldDuotone";
import { BridgeIcon } from "./bridge";
import { MoonPieIcon } from "./moonpie";
import { MoonPieInactiveIcon } from "./moonpie-inactive";
import { TelegramIcon, XIcon } from "./social-icons";
import { xRWAIcon } from "./token-icons";

const Icon = {
  ArrowDownIcon,
  BondedIcon,
  BondingCurveIcon,
  BridgeIcon,
  SwapIcon,
  CopyIcon,
  CreatorIcon,
  DoubleAltArrowLeftIcon,
  DoubleAltArrowRightIcon,
  FeaturedIcon,
  GalleryAddIcon,
  GasIcon,
  GiftIcon,
  GlobalIcon,
  GoBackIcon: ArrowLeftIcon,
  MarketCapIcon,
  MoonPieIcon,
  MoonPieInactiveIcon,
  NewFilterIcon,
  RankingIcon,
  LaunchIcon,
  SearchIcon,
  ShareIcon,
  StarFilledIcon,
  StarIcon,
  TelegramIcon,
  VerifiedIcon,
  WebsiteIcon,
  WidgetIcon,
  XIcon,
  xRWAIcon,
};

export type IconName = keyof typeof Icon;
export default Icon;
