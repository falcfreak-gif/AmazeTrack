export type MapActivityId =
  // Foot Sports (GPS + Vehicle check ON)
  | 'running'
  | 'jogging'
  | 'trail_running'
  | 'walking'
  | 'hiking'
  | 'sprint_track'
  // Cycle Sports (GPS + Vehicle ride)
  | 'cycling'
  | 'mountain_biking'
  | 'gravel_ride'
  | 'ebike'
  | 'handcycle'
  | 'bmx'
  // Motor & Wheeled (GPS + Vehicle ride)
  | 'bike_riding'
  | 'skating'
  | 'skateboarding'
  | 'roller_skating'
  | 'wheelchair'
  | 'driving'
  // Racket Sports (Simple Timer)
  | 'badminton'
  | 'shuttlecock'
  | 'table_tennis'
  | 'tennis'
  | 'squash'
  | 'pickleball'
  | 'padel'
  | 'racquetball'
  // Ball & Team Sports (Simple Timer)
  | 'football'
  | 'cricket'
  | 'basketball'
  | 'volleyball'
  | 'baseball'
  | 'softball'
  | 'rugby'
  | 'american_football'
  | 'hockey'
  | 'ice_hockey'
  | 'handball'
  | 'kabaddi'
  | 'kho_kho'
  | 'futsal'
  | 'golf'
  | 'bowling'
  | 'lacrosse'
  | 'dodgeball'
  | 'sepak_takraw'
  // Combat & Strength (Simple Timer)
  | 'arm_wrestling'
  | 'boxing'
  | 'wrestling'
  | 'mma'
  | 'kickboxing'
  | 'muay_thai'
  | 'karate'
  | 'taekwondo'
  | 'judo'
  | 'bjj'
  | 'fencing'
  | 'strength'
  | 'weightlifting'
  | 'powerlifting'
  | 'bodybuilding'
  | 'bodyweight'
  | 'crossfit'
  // Water Sports (Open-water GPS or Pool Timer)
  | 'swimming'
  | 'open_water_swim'
  | 'kayaking'
  | 'canoeing'
  | 'rowing'
  | 'paddleboarding'
  | 'surfing'
  | 'kitesurfing'
  | 'sailing'
  | 'water_polo'
  | 'diving'
  // Winter & Outdoor (GPS or Timer)
  | 'alpine_skiing'
  | 'backcountry_skiing'
  | 'nordic_skiing'
  | 'snowboarding'
  | 'ice_skating'
  | 'snowshoeing'
  | 'rock_climbing'
  | 'bouldering'
  | 'horse_riding'
  | 'archery'
  | 'triathlon'
  // Fitness & Indoor (Simple Timer)
  | 'weight_loss'
  | 'core'
  | 'hiit'
  | 'yoga'
  | 'pilates'
  | 'jump_rope'
  | 'treadmill'
  | 'indoor_cycling'
  | 'elliptical'
  | 'stair_stepper'
  | 'gymnastics'
  | 'dance'
  | 'aerobics'
  | 'meditation';

export type MapActivityCategory = 'on_foot' | 'ride' | 'timer';

export type MapActivityTrackingMode = 'gps' | 'timer';

export type MapActivityGroup =
  | 'Foot Sports'
  | 'Cycle Sports'
  | 'Motor & Wheeled'
  | 'Racket Sports'
  | 'Ball & Team Sports'
  | 'Combat & Strength'
  | 'Water Sports'
  | 'Winter & Outdoor'
  | 'Fitness & Indoor';

export const MAP_ACTIVITY_GROUPS: MapActivityGroup[] = [
  'Foot Sports',
  'Cycle Sports',
  'Motor & Wheeled',
  'Racket Sports',
  'Ball & Team Sports',
  'Combat & Strength',
  'Water Sports',
  'Winter & Outdoor',
  'Fitness & Indoor',
];

export interface MapActivityOption {
  id: MapActivityId;
  label: string;
  shortLabel: string;
  category: MapActivityCategory;
  group: MapActivityGroup;
  /** 'gps' uses live map tracking; 'timer' uses a simple Start/Pause/Finish stopwatch without map/GPS */
  trackingMode: MapActivityTrackingMode;
  keywords: string[];
  /** True ONLY for non-vehicle on-foot GPS activities (Run, Jogging, Trail Run, Walk, Hike, Track) */
  detectVehicleMovement: boolean;
  /** True for wheeled / motorized / watercraft GPS activities where vehicle alerts must stay off */
  isVehicleActivity: boolean;
  /** Realistic GPS speed ceiling in km/h before treating a jump as a GPS glitch */
  maxSpeedKmh: number;
  /** Whether footstep & cadence telemetry makes sense for this activity */
  tracksSteps: boolean;
  /** Primary display metric in live HUD & history */
  metricMode: 'pace' | 'speed' | 'timer';
  /** Approximate kcal burned per km (for GPS activities) */
  kcalPerKm: number;
  /** Approximate kcal burned per minute (for Timer activities) */
  kcalPerMin: number;
  subtitle: string;
}

function makeTimerSport(
  id: MapActivityId,
  label: string,
  shortLabel: string,
  group: MapActivityGroup,
  kcalPerMin: number,
  keywords: string[],
  subtitle?: string
): MapActivityOption {
  return {
    id,
    label,
    shortLabel,
    category: 'timer',
    group,
    trackingMode: 'timer',
    keywords: [label.toLowerCase(), shortLabel.toLowerCase(), group.toLowerCase(), ...keywords],
    detectVehicleMovement: false,
    isVehicleActivity: false,
    maxSpeedKmh: 0,
    tracksSteps: false,
    metricMode: 'timer',
    kcalPerKm: 0,
    kcalPerMin,
    subtitle: subtitle || `${group} · Start timer`,
  };
}

function makeGpsRideSport(
  id: MapActivityId,
  label: string,
  shortLabel: string,
  group: MapActivityGroup,
  maxSpeedKmh: number,
  kcalPerKm: number,
  kcalPerMin: number,
  keywords: string[],
  subtitle: string
): MapActivityOption {
  return {
    id,
    label,
    shortLabel,
    category: 'ride',
    group,
    trackingMode: 'gps',
    keywords: [label.toLowerCase(), shortLabel.toLowerCase(), group.toLowerCase(), ...keywords],
    detectVehicleMovement: false,
    isVehicleActivity: true,
    maxSpeedKmh,
    tracksSteps: false,
    metricMode: 'speed',
    kcalPerKm,
    kcalPerMin,
    subtitle,
  };
}

export const MAP_ACTIVITY_OPTIONS: MapActivityOption[] = [
  // ==========================================
  // 1. FOOT SPORTS (GPS Map + Vehicle Check ON)
  // ==========================================
  {
    id: 'running',
    label: 'Running',
    shortLabel: 'Run',
    category: 'on_foot',
    group: 'Foot Sports',
    trackingMode: 'gps',
    keywords: ['run', 'running', 'sprint', 'road', 'marathon', '5k', '10k', 'foot'],
    detectVehicleMovement: true,
    isVehicleActivity: false,
    maxSpeedKmh: 38,
    tracksSteps: true,
    metricMode: 'pace',
    kcalPerKm: 62,
    kcalPerMin: 11,
    subtitle: 'Road Run, Marathon, 5K, 10K · GPS Map',
  },
  {
    id: 'jogging',
    label: 'Jogging',
    shortLabel: 'Jog',
    category: 'on_foot',
    group: 'Foot Sports',
    trackingMode: 'gps',
    keywords: ['jog', 'jogging', 'easy run', 'recovery', 'foot'],
    detectVehicleMovement: true,
    isVehicleActivity: false,
    maxSpeedKmh: 34,
    tracksSteps: true,
    metricMode: 'pace',
    kcalPerKm: 56,
    kcalPerMin: 8.5,
    subtitle: 'Easy pace outdoor jog · GPS Map',
  },
  {
    id: 'trail_running',
    label: 'Trail Run',
    shortLabel: 'Trail',
    category: 'on_foot',
    group: 'Foot Sports',
    trackingMode: 'gps',
    keywords: ['trail', 'trail run', 'offroad', 'mountain run', 'dirt'],
    detectVehicleMovement: true,
    isVehicleActivity: false,
    maxSpeedKmh: 38,
    tracksSteps: true,
    metricMode: 'pace',
    kcalPerKm: 68,
    kcalPerMin: 11.5,
    subtitle: 'Off-road & mountain trail running · GPS Map',
  },
  {
    id: 'walking',
    label: 'Walking',
    shortLabel: 'Walk',
    category: 'on_foot',
    group: 'Foot Sports',
    trackingMode: 'gps',
    keywords: ['walk', 'walking', 'stroll', 'brisk walk', 'steps'],
    detectVehicleMovement: true,
    isVehicleActivity: false,
    maxSpeedKmh: 28,
    tracksSteps: true,
    metricMode: 'pace',
    kcalPerKm: 45,
    kcalPerMin: 4.5,
    subtitle: 'Brisk or casual outdoor walk · GPS Map',
  },
  {
    id: 'hiking',
    label: 'Hiking',
    shortLabel: 'Hike',
    category: 'on_foot',
    group: 'Foot Sports',
    trackingMode: 'gps',
    keywords: ['hike', 'hiking', 'trek', 'trekking', 'mountain'],
    detectVehicleMovement: true,
    isVehicleActivity: false,
    maxSpeedKmh: 28,
    tracksSteps: true,
    metricMode: 'pace',
    kcalPerKm: 58,
    kcalPerMin: 7,
    subtitle: 'Trekking & mountain hikes · GPS Map',
  },
  {
    id: 'sprint_track',
    label: 'Track & Athletics',
    shortLabel: 'Track',
    category: 'on_foot',
    group: 'Foot Sports',
    trackingMode: 'gps',
    keywords: ['track', 'athletics', 'sprint', 'sprinting', 'relay', 'hurdles'],
    detectVehicleMovement: true,
    isVehicleActivity: false,
    maxSpeedKmh: 42,
    tracksSteps: true,
    metricMode: 'pace',
    kcalPerKm: 66,
    kcalPerMin: 12,
    subtitle: 'Track sprints, relays & athletics · GPS Map',
  },

  // ==========================================
  // 2. CYCLE SPORTS (GPS Map · Vehicle Ride · No Vehicle Alert)
  // ==========================================
  makeGpsRideSport(
    'cycling',
    'Cycling',
    'Cycling',
    'Cycle Sports',
    95,
    28,
    9,
    ['cycle', 'ride', 'bicycle', 'road bike', 'commute'],
    'Road Ride, Commute, City Cycling · GPS Map'
  ),
  makeGpsRideSport(
    'mountain_biking',
    'Mountain Bike Ride',
    'MTB',
    'Cycle Sports',
    85,
    34,
    10,
    ['mtb', 'mountain bike', 'mountain biking', 'trail bike', 'downhill'],
    'Off-road & mountain bike trails · GPS Map'
  ),
  makeGpsRideSport(
    'gravel_ride',
    'Gravel Ride',
    'Gravel',
    'Cycle Sports',
    85,
    31,
    9.5,
    ['gravel', 'cyclocross', 'dirt bike', 'cycle'],
    'Mixed-surface gravel cycling · GPS Map'
  ),
  makeGpsRideSport(
    'ebike',
    'E-Bike Ride',
    'E-Bike',
    'Cycle Sports',
    75,
    16,
    5.5,
    ['ebike', 'e-bike', 'electric bike', 'pedal assist'],
    'Electric bicycle ride · GPS Map'
  ),
  makeGpsRideSport(
    'handcycle',
    'Handcycle',
    'Handcycle',
    'Cycle Sports',
    65,
    26,
    8,
    ['handcycle', 'adaptive', 'cycle'],
    'Handcycle road & path ride · GPS Map'
  ),
  makeGpsRideSport(
    'bmx',
    'BMX',
    'BMX',
    'Cycle Sports',
    65,
    28,
    8.5,
    ['bmx', 'freestyle', 'bike'],
    'BMX racing & street riding · GPS Map'
  ),

  // ==========================================
  // 3. MOTOR & WHEELED (GPS Map · Vehicle Ride · No Vehicle Alert)
  // ==========================================
  makeGpsRideSport(
    'bike_riding',
    'Bike Riding',
    'Bike Ride',
    'Motor & Wheeled',
    190,
    8,
    2.5,
    ['bike', 'motorcycle', 'motorbike', 'scooter', 'two wheeler', 'moped', 'motocross'],
    'Motorcycle or scooter ride · GPS Map'
  ),
  makeGpsRideSport(
    'skating',
    'Inline Skating',
    'Skate',
    'Motor & Wheeled',
    60,
    32,
    8,
    ['skate', 'skating', 'rollerblade', 'inline'],
    'Inline skating & blading · GPS Map'
  ),
  makeGpsRideSport(
    'skateboarding',
    'Skateboarding',
    'Skateboard',
    'Motor & Wheeled',
    55,
    26,
    6.5,
    ['skateboard', 'longboard', 'cruiser', 'skate'],
    'Skateboard & longboard routes · GPS Map'
  ),
  makeGpsRideSport(
    'roller_skating',
    'Roller Skating',
    'Roller',
    'Motor & Wheeled',
    50,
    30,
    7.5,
    ['roller', 'quad skate', 'skating'],
    'Quad & outdoor roller skating · GPS Map'
  ),
  makeGpsRideSport(
    'wheelchair',
    'Wheelchair',
    'Wheelchair',
    'Motor & Wheeled',
    45,
    35,
    6.5,
    ['wheelchair', 'adaptive', 'push'],
    'Wheelchair road & track · GPS Map'
  ),
  makeGpsRideSport(
    'driving',
    'Road Drive',
    'Drive',
    'Motor & Wheeled',
    200,
    0,
    0,
    ['drive', 'driving', 'car', 'road trip', 'auto', 'motorsport'],
    'Car & road trip GPS tracking · GPS Map'
  ),

  // ==========================================
  // 4. RACKET SPORTS (Simple Start Timer)
  // ==========================================
  makeTimerSport('badminton', 'Badminton', 'Badminton', 'Racket Sports', 7.5, ['badminton', 'shuttle', 'court', 'racket']),
  makeTimerSport('shuttlecock', 'Shuttlecock', 'Shuttle', 'Racket Sports', 7.5, ['shuttlecock', 'shuttle', 'badminton', 'feather', 'court']),
  makeTimerSport('table_tennis', 'Table Tennis', 'Ping Pong', 'Racket Sports', 5.5, ['table tennis', 'ping pong', 'tt', 'paddle']),
  makeTimerSport('tennis', 'Tennis', 'Tennis', 'Racket Sports', 8, ['tennis', 'court', 'singles', 'doubles']),
  makeTimerSport('squash', 'Squash', 'Squash', 'Racket Sports', 10, ['squash', 'court', 'racket']),
  makeTimerSport('pickleball', 'Pickleball', 'Pickleball', 'Racket Sports', 6.5, ['pickleball', 'paddle', 'court']),
  makeTimerSport('padel', 'Padel', 'Padel', 'Racket Sports', 7.5, ['padel', 'padel tennis', 'court']),
  makeTimerSport('racquetball', 'Racquetball', 'Racquet', 'Racket Sports', 9, ['racquetball', 'racket', 'court']),

  // ==========================================
  // 5. BALL & TEAM SPORTS (Simple Start Timer)
  // ==========================================
  makeTimerSport('football', 'Football / Soccer', 'Football', 'Ball & Team Sports', 9.5, ['football', 'soccer', 'pitch', 'goal', 'turf']),
  makeTimerSport('cricket', 'Cricket', 'Cricket', 'Ball & Team Sports', 6, ['cricket', 'bat', 'bowl', 'nets', 'pitch']),
  makeTimerSport('basketball', 'Basketball', 'Basketball', 'Ball & Team Sports', 9, ['basketball', 'hoops', 'court', 'dunk']),
  makeTimerSport('volleyball', 'Volleyball', 'Volleyball', 'Ball & Team Sports', 6.5, ['volleyball', 'beach volleyball', 'net']),
  makeTimerSport('baseball', 'Baseball', 'Baseball', 'Ball & Team Sports', 5.5, ['baseball', 'diamond', 'batting']),
  makeTimerSport('softball', 'Softball', 'Softball', 'Ball & Team Sports', 5.5, ['softball', 'diamond']),
  makeTimerSport('rugby', 'Rugby', 'Rugby', 'Ball & Team Sports', 10, ['rugby', 'union', 'league', 'scrum']),
  makeTimerSport('american_football', 'American Football', 'NFL / Grid', 'Ball & Team Sports', 9, ['american football', 'gridiron', 'flag football']),
  makeTimerSport('hockey', 'Field Hockey', 'Hockey', 'Ball & Team Sports', 9, ['hockey', 'field hockey', 'stick']),
  makeTimerSport('ice_hockey', 'Ice Hockey', 'Ice Hockey', 'Ball & Team Sports', 9.5, ['ice hockey', 'rink', 'puck']),
  makeTimerSport('handball', 'Handball', 'Handball', 'Ball & Team Sports', 9, ['handball', 'team handball']),
  makeTimerSport('kabaddi', 'Kabaddi', 'Kabaddi', 'Ball & Team Sports', 9.5, ['kabaddi', 'raid', 'mat']),
  makeTimerSport('kho_kho', 'Kho-Kho', 'Kho-Kho', 'Ball & Team Sports', 8.5, ['kho kho', 'khokho', 'chase']),
  makeTimerSport('futsal', 'Futsal', 'Futsal', 'Ball & Team Sports', 9.5, ['futsal', 'indoor football', 'indoor soccer']),
  makeTimerSport('golf', 'Golf', 'Golf', 'Ball & Team Sports', 4.5, ['golf', 'driving range', 'course']),
  makeTimerSport('bowling', 'Bowling', 'Bowling', 'Ball & Team Sports', 3.5, ['bowling', 'alley', 'ten pin']),
  makeTimerSport('lacrosse', 'Lacrosse', 'Lacrosse', 'Ball & Team Sports', 9, ['lacrosse', 'stick']),
  makeTimerSport('dodgeball', 'Dodgeball', 'Dodgeball', 'Ball & Team Sports', 7, ['dodgeball', 'court']),
  makeTimerSport('sepak_takraw', 'Sepak Takraw', 'Takraw', 'Ball & Team Sports', 8, ['sepak takraw', 'kick volleyball']),

  // ==========================================
  // 6. COMBAT & STRENGTH (Simple Start Timer)
  // ==========================================
  makeTimerSport('arm_wrestling', 'Arm Wrestling', 'Arm Wrestl', 'Combat & Strength', 6.5, ['arm wrestling', 'armwrestling', 'grip', 'table', 'forearm']),
  makeTimerSport('boxing', 'Boxing', 'Boxing', 'Combat & Strength', 10.5, ['boxing', 'sparring', 'heavy bag', 'punch']),
  makeTimerSport('wrestling', 'Wrestling', 'Wrestling', 'Combat & Strength', 10, ['wrestling', 'grappling', 'freestyle', 'mat']),
  makeTimerSport('mma', 'MMA', 'MMA', 'Combat & Strength', 11, ['mma', 'mixed martial arts', 'cage', 'fight']),
  makeTimerSport('kickboxing', 'Kickboxing', 'Kickbox', 'Combat & Strength', 10.5, ['kickboxing', 'striking', 'bag']),
  makeTimerSport('muay_thai', 'Muay Thai', 'Muay Thai', 'Combat & Strength', 11, ['muay thai', 'thai boxing', 'clinch']),
  makeTimerSport('karate', 'Karate', 'Karate', 'Combat & Strength', 8.5, ['karate', 'dojo', 'kata', 'martial arts']),
  makeTimerSport('taekwondo', 'Taekwondo', 'Taekwondo', 'Combat & Strength', 9, ['taekwondo', 'tkd', 'kicks', 'martial arts']),
  makeTimerSport('judo', 'Judo', 'Judo', 'Combat & Strength', 9.5, ['judo', 'throws', 'mat', 'martial arts']),
  makeTimerSport('bjj', 'Brazilian Jiu-Jitsu', 'BJJ', 'Combat & Strength', 9.5, ['bjj', 'jiu jitsu', 'grappling', 'rolling']),
  makeTimerSport('fencing', 'Fencing', 'Fencing', 'Combat & Strength', 7.5, ['fencing', 'foil', 'epee', 'sabre']),
  makeTimerSport('strength', 'Strength Training', 'Strength', 'Combat & Strength', 6.5, ['strength', 'gym', 'weights', 'resistance', 'lifting'], 'Resistance, Weights, Gym Sessions · Start timer'),
  makeTimerSport('weightlifting', 'Weightlifting', 'Weights', 'Combat & Strength', 7, ['weightlifting', 'olympic lifting', 'barbell', 'snatch']),
  makeTimerSport('powerlifting', 'Powerlifting', 'Powerlift', 'Combat & Strength', 6.5, ['powerlifting', 'squat', 'bench', 'deadlift']),
  makeTimerSport('bodybuilding', 'Bodybuilding', 'Bodybuild', 'Combat & Strength', 6.5, ['bodybuilding', 'hypertrophy', 'gym']),
  makeTimerSport('bodyweight', 'Bodyweight & Calisthenics', 'Calisthenics', 'Combat & Strength', 7.5, ['bodyweight', 'calisthenics', 'pushups', 'pullups', 'street workout'], 'Push-ups, Pull-ups, Calisthenics · Start timer'),
  makeTimerSport('crossfit', 'CrossFit', 'CrossFit', 'Combat & Strength', 11, ['crossfit', 'wod', 'functional fitness']),

  // ==========================================
  // 7. WATER SPORTS (Pool Timer OR Open-Water GPS)
  // ==========================================
  makeTimerSport('swimming', 'Swimming', 'Swim', 'Water Sports', 9.5, ['swim', 'swimming', 'pool', 'laps', 'freestyle', 'breaststroke'], 'Pool Laps & Swim Sessions · Start timer'),
  makeGpsRideSport('open_water_swim', 'Open Water Swim', 'Open Swim', 'Water Sports', 20, 180, 10, ['open water', 'ocean swim', 'lake swim', 'swim'], 'Lake or ocean swimming · GPS Map'),
  makeGpsRideSport('kayaking', 'Kayaking', 'Kayak', 'Water Sports', 35, 42, 6.5, ['kayak', 'kayaking', 'paddle'], 'Open-water kayaking · GPS Map'),
  makeGpsRideSport('canoeing', 'Canoeing', 'Canoe', 'Water Sports', 35, 40, 6, ['canoe', 'canoeing', 'paddle'], 'River or lake canoeing · GPS Map'),
  makeGpsRideSport('rowing', 'Rowing', 'Row', 'Water Sports', 35, 48, 8.5, ['row', 'rowing', 'boat', 'scull'], 'On-water rowing · GPS Map'),
  makeGpsRideSport('paddleboarding', 'Stand Up Paddling', 'SUP', 'Water Sports', 30, 36, 6, ['sup', 'paddleboard', 'stand up paddling', 'paddle'], 'Stand up paddleboarding · GPS Map'),
  makeGpsRideSport('surfing', 'Surfing', 'Surf', 'Water Sports', 55, 35, 6.5, ['surf', 'surfing', 'waves', 'ocean'], 'Ocean wave surfing · GPS Map'),
  makeGpsRideSport('kitesurfing', 'Kitesurfing', 'Kitesurf', 'Water Sports', 75, 28, 7.5, ['kitesurf', 'windsurf', 'kiteboarding'], 'Kitesurfing & windsurfing · GPS Map'),
  makeGpsRideSport('sailing', 'Sailing', 'Sail', 'Water Sports', 70, 18, 4, ['sail', 'sailing', 'yacht', 'boat'], 'Sailing GPS track · GPS Map'),
  makeTimerSport('water_polo', 'Water Polo', 'Water Polo', 'Water Sports', 10, ['water polo', 'pool']),
  makeTimerSport('diving', 'Diving', 'Diving', 'Water Sports', 6, ['diving', 'freediving', 'scuba', 'snorkeling']),

  // ==========================================
  // 8. WINTER & OUTDOOR (GPS or Timer)
  // ==========================================
  makeGpsRideSport('alpine_skiing', 'Alpine Skiing', 'Ski', 'Winter & Outdoor', 130, 22, 7.5, ['ski', 'skiing', 'alpine', 'downhill', 'snow'], 'Downhill alpine skiing · GPS Map'),
  makeGpsRideSport('backcountry_skiing', 'Backcountry Skiing', 'Backcountry', 'Winter & Outdoor', 95, 36, 9, ['backcountry', 'ski touring', 'ski'], 'Off-piste backcountry skiing · GPS Map'),
  makeGpsRideSport('nordic_skiing', 'Nordic Skiing', 'Nordic Ski', 'Winter & Outdoor', 55, 55, 10, ['nordic', 'cross country ski', 'xc ski'], 'Cross-country skiing · GPS Map'),
  makeGpsRideSport('snowboarding', 'Snowboarding', 'Snowboard', 'Winter & Outdoor', 120, 24, 7.5, ['snowboard', 'snowboarding', 'snow'], 'Snowboarding slopes · GPS Map'),
  makeTimerSport('ice_skating', 'Ice Skating', 'Ice Skate', 'Winter & Outdoor', 7, ['ice skating', 'figure skating', 'rink']),
  makeGpsRideSport('snowshoeing', 'Snowshoeing', 'Snowshoe', 'Winter & Outdoor', 25, 62, 8, ['snowshoe', 'snowshoeing', 'winter hike'], 'Snowshoe winter trail · GPS Map'),
  makeTimerSport('rock_climbing', 'Rock Climbing', 'Climbing', 'Winter & Outdoor', 8.5, ['climbing', 'rock climbing', 'lead', 'top rope']),
  makeTimerSport('bouldering', 'Bouldering', 'Boulder', 'Winter & Outdoor', 8, ['bouldering', 'climbing gym', 'wall']),
  makeGpsRideSport('horse_riding', 'Horse Riding', 'Equestrian', 'Winter & Outdoor', 75, 22, 5.5, ['horse', 'horse riding', 'equestrian', 'polo'], 'Horseback & equestrian ride · GPS Map'),
  makeTimerSport('archery', 'Archery', 'Archery', 'Winter & Outdoor', 4, ['archery', 'bow', 'arrow', 'target']),
  makeGpsRideSport('triathlon', 'Triathlon', 'Triathlon', 'Winter & Outdoor', 95, 45, 11, ['triathlon', 'ironman', 'duathlon', 'multisport'], 'Swim, Bike & Run multisport · GPS Map'),

  // ==========================================
  // 9. FITNESS & INDOOR (Simple Start Timer)
  // ==========================================
  makeTimerSport('weight_loss', 'Cardio & Conditioning', 'Cardio', 'Fitness & Indoor', 9.5, ['cardio', 'conditioning', 'fat burn', 'weight loss', 'metcon'], 'Conditioning & Cardio · Start timer'),
  makeTimerSport('core', 'Core & Mobility', 'Core', 'Fitness & Indoor', 5.5, ['core', 'abs', 'plank', 'mobility', 'stretching'], 'Planks, Core & Mobility · Start timer'),
  makeTimerSport('hiit', 'HIIT', 'HIIT', 'Fitness & Indoor', 11.5, ['hiit', 'interval', 'tabata', 'circuit']),
  makeTimerSport('yoga', 'Yoga', 'Yoga', 'Fitness & Indoor', 4, ['yoga', 'vinyasa', 'hatha', 'flexibility']),
  makeTimerSport('pilates', 'Pilates', 'Pilates', 'Fitness & Indoor', 5, ['pilates', 'reformer', 'core']),
  makeTimerSport('jump_rope', 'Jump Rope', 'Jump Rope', 'Fitness & Indoor', 11.5, ['jump rope', 'skipping', 'skipping rope']),
  makeTimerSport('treadmill', 'Treadmill Run', 'Treadmill', 'Fitness & Indoor', 10, ['treadmill', 'indoor run', 'virtual run']),
  makeTimerSport('indoor_cycling', 'Indoor Cycling', 'Spin', 'Fitness & Indoor', 9, ['indoor cycling', 'spin', 'stationary bike', 'zwift']),
  makeTimerSport('elliptical', 'Elliptical', 'Elliptical', 'Fitness & Indoor', 8, ['elliptical', 'cross trainer']),
  makeTimerSport('stair_stepper', 'Stair Stepper', 'Stairs', 'Fitness & Indoor', 9, ['stair stepper', 'stairmaster', 'stairs']),
  makeTimerSport('gymnastics', 'Gymnastics', 'Gymnastics', 'Fitness & Indoor', 7.5, ['gymnastics', 'tumbling', 'rings', 'bars']),
  makeTimerSport('dance', 'Dance & Zumba', 'Dance', 'Fitness & Indoor', 7.5, ['dance', 'zumba', 'hip hop', 'choreography']),
  makeTimerSport('aerobics', 'Aerobics', 'Aerobics', 'Fitness & Indoor', 7.5, ['aerobics', 'step aerobics', 'group fitness']),
  makeTimerSport('meditation', 'Breathwork & Recovery', 'Recovery', 'Fitness & Indoor', 2, ['meditation', 'breathwork', 'recovery', 'cooldown', 'stretching']),
];

export const MAP_ACTIVITY_BY_ID: Record<MapActivityId, MapActivityOption> =
  MAP_ACTIVITY_OPTIONS.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<MapActivityId, MapActivityOption>
  );

export function isValidMapActivityId(value: unknown): value is MapActivityId {
  return typeof value === 'string' && value in MAP_ACTIVITY_BY_ID;
}

export function getMapActivityMeta(id?: string | null): MapActivityOption {
  if (id && isValidMapActivityId(id)) {
    return MAP_ACTIVITY_BY_ID[id];
  }
  return MAP_ACTIVITY_BY_ID.running;
}

export function formatSpeedKmhFromPace(paceMinPerKm: number): string {
  if (!paceMinPerKm || !isFinite(paceMinPerKm) || paceMinPerKm <= 0) return '0.0';
  const speedKmh = 60 / paceMinPerKm;
  if (!isFinite(speedKmh) || speedKmh <= 0 || speedKmh > 260) return '0.0';
  return speedKmh.toFixed(1);
}

export function formatSpeedKmhFromTotals(distanceKm: number, durationSec: number): string {
  if (!distanceKm || distanceKm <= 0.005 || !durationSec || durationSec <= 0) return '0.0';
  const speedKmh = distanceKm / (durationSec / 3600);
  if (!isFinite(speedKmh) || speedKmh <= 0 || speedKmh > 260) return '0.0';
  return speedKmh.toFixed(1);
}

export function formatMapSessionTitle(
  mode: 'solo' | 'duo',
  activityId?: string | null,
  partnerName?: string | null
): string {
  const meta = getMapActivityMeta(activityId);
  if (mode === 'duo') {
    return partnerName ? `Duo ${meta.label} with ${partnerName}` : `Duo ${meta.label}`;
  }
  return `Solo ${meta.label}`;
}
