import { Game } from './utils.js';
import { GQL_OPERATIONS } from './constants.js';

class TimedDrop {
  constructor(campaign, data, claimedBenefits) {
    this.campaign = campaign;
    this.id = data.id || '';
    this.name = data.name || 'Unknown Drop';
    this.requiredMinutes = data.requiredMinutesWatched || 0;
    self = data.self || {};
    this.currentMinutes = self.currentMinutesWatched || 0;
    this.claimId = self.dropInstanceID || null;
    this.canClaim = self.isClaimed === false && this.currentMinutes >= this.requiredMinutes;
    this.claimed = self.isClaimed || false;

    // Calculate if this drop has been partially claimed
    if (claimedBenefits) {
      for (const benefitId of Object.keys(claimedBenefits)) {
        if (benefitId === this.id) {
          this.claimed = true;
          break;
        }
      }
    }
  }

  updateMinutes(minutes) {
    this.currentMinutes = minutes;
    this.canClaim = !this.claimed && this.currentMinutes >= this.requiredMinutes;
    this.campaign.twitch.emit('drop_update', {
      dropId: this.id,
      name: this.name,
      currentMinutes: this.currentMinutes,
      requiredMinutes: this.requiredMinutes,
      canClaim: this.canClaim,
    });
  }

  updateClaim(claimId) {
    this.claimId = claimId;
  }

  async claim() {
    if (!this.claimId || this.claimed) {
      return false;
    }

    try {
      const operation = {
        ...GQL_OPERATIONS.ClaimDrop,
        variables: {
          input: {
            dropInstanceID: this.claimId,
          },
        },
      };

      await this.campaign.twitch.gqlRequest(operation);
      this.claimed = true;
      this.canClaim = false;

      this.campaign.twitch.emit('drop_claimed', {
        dropId: this.id,
        name: this.name,
      });

      return true;
    } catch (error) {
      this.campaign.twitch.emit('claim_error', error.message);
      return false;
    }
  }

  canEarn(channel) {
    if (!channel || !channel.online) return false;
    if (this.claimed) return false;
    if (!this.campaign.canEarn(channel)) return false;
    return true;
  }

  display({ countdown = true, subone = false } = {}) {
    this.campaign.twitch.emit('drop_display', {
      drop: this,
      countdown,
      subone,
    });
  }

  toJSON() {
    return {
      id: this.id,
      name: this.name,
      requiredMinutes: this.requiredMinutes,
      currentMinutes: this.currentMinutes,
      claimed: this.claimed,
      canClaim: this.canClaim,
    };
  }
}

class DropsCampaign {
  constructor(twitch, data, claimedBenefits) {
    this.twitch = twitch;
    this.id = data.id || '';
    this.name = data.name || 'Unknown Campaign';
    this.game = data.game ? new Game(data.game) : null;
    this.active = data.status === 'ACTIVE';
    this.upcoming = data.status === 'UPCOMING';
    this.expired = data.status === 'EXPIRED';
    this.eligible = data.self?.isAccountConnected || true;

    // Time information
    this.startsAt = data.startAt ? new Date(data.startAt).getTime() : 0;
    this.endsAt = data.endAt ? new Date(data.endAt).getTime() : 0;
    this.remainingMinutes = data.self?.totalMinutesWatched || 0;

    // ACL
    this.allowedChannels = [];
    if (data.allow && data.allow.isEnabled !== false && data.allow.channels) {
      this.allowedChannels = data.allow.channels.map(ch => ({
        id: parseInt(ch.id),
        login: ch.login || ch.name,
        name: ch.displayName || ch.name,
      }));
    }

    // Create drops
    this.drops = [];
    if (data.timeBasedDrops) {
      for (const dropData of data.timeBasedDrops) {
        const drop = new TimedDrop(this, dropData, claimedBenefits);
        this.drops.push(drop);
      }
    }

    // Calculate availability
    this.availability = this.endsAt - Date.now();
  }

  get firstDrop() {
    return this.drops.find(drop => !drop.claimed) || this.drops[0];
  }

  get timeTriggers() {
    const triggers = [];
    if (this.startsAt > 0) {
      triggers.push(this.startsAt);
    }
    if (this.endsAt > 0) {
      triggers.push(this.endsAt);
    }
    return triggers;
  }

  canEarn(channel) {
    if (!channel || !channel.online) return false;
    if (this.expired) return false;
    if (!this.eligible) return false;
    if (!this.game) return false;

    // Check if channel is streaming this game
    if (channel.game && channel.game.id !== this.game.id) {
      return false;
    }

    // Check ACL
    if (this.allowedChannels.length > 0) {
      const isAllowed = this.allowedChannels.some(ch => ch.id === channel.id);
      if (!isAllowed) return false;
    }

    return true;
  }

  canEarnWithin(timestamp) {
    // Can earn if campaign is active or will be active within the given time
    if (this.active) return true;
    if (this.upcoming && this.startsAt <= timestamp) return true;
    return false;
  }

  bumpMinutes(channel) {
    // Bump minutes for all drops in this campaign
    for (const drop of this.drops) {
      if (drop.canEarn(channel)) {
        // Simulate minute progress
        const newMinutes = Math.min(drop.currentMinutes + 1, drop.requiredMinutes);
        drop.updateMinutes(newMinutes);
      }
    }
  }

  toJSON() {
    return {
      id: this.id,
      name: this.name,
      game: this.game,
      active: this.active,
      upcoming: this.upcoming,
      expired: this.expired,
      eligible: this.eligible,
      startsAt: this.startsAt,
      endsAt: this.endsAt,
      remainingMinutes: this.remainingMinutes,
      allowedChannels: this.allowedChannels,
      drops: this.drops,
    };
  }
}

class InventoryManager {
  constructor(twitch) {
    this.twitch = twitch;
    this.campaigns = [];
    this.drops = new Map();
  }

  createCampaign(data, claimedBenefits) {
    const campaign = new DropsCampaign(this.twitch, data, claimedBenefits);

    // Index drops
    for (const drop of campaign.drops) {
      this.drops.set(drop.id, drop);
    }

    return campaign;
  }

  getDrop(dropId) {
    return this.drops.get(dropId);
  }

  getActiveCampaign(channel) {
    if (!this.twitch.wantedGames || this.twitch.wantedGames.length === 0) {
      return null;
    }

    const watchingChannel = channel || this.twitch.watchingChannel;
    if (!watchingChannel) {
      return null;
    }

    const earnableCampaigns = [];
    for (const campaign of this.campaigns) {
      if (campaign.canEarn(watchingChannel)) {
        earnableCampaigns.push(campaign);
      }
    }

    if (earnableCampaigns.length === 0) {
      return null;
    }

    // Sort by remaining minutes (ascending)
    earnableCampaigns.sort((a, b) => a.remainingMinutes - b.remainingMinutes);
    return earnableCampaigns[0];
  }

  clear() {
    this.campaigns = [];
    this.drops.clear();
  }

  toJSON() {
    return {
      campaigns: this.campaigns,
      dropCount: this.drops.size,
    };
  }
}

export { InventoryManager, DropsCampaign, TimedDrop };
export default InventoryManager;
