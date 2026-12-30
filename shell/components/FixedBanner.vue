<script>
import { MANAGEMENT } from '@shell/config/types';
import { SETTING } from '@shell/config/settings';
import isEmpty from 'lodash/isEmpty';
import { getIndividualBanners, overlayIndividualBanners } from '@shell/utils/banners';
import { RcButton } from '@components/RcButton';

export default {
  components: { RcButton },

  props: {
    header: {
      type:    Boolean,
      default: false
    },
    consent: {
      type:    Boolean,
      default: false
    },
    footer: {
      type:    Boolean,
      default: false
    },
  },

  data() {
    return {
      showDialog:  true,
      showHeader:  false,
      showFooter:  false,
      showConsent: false,
      banner:      {},
    };
  },

  methods: {
    hideDialog() {
      this.showDialog = false;
    },
    handleLineBreaksConsentText(banner) {
      if (banner.text?.length) {
        // split text by newline char
        const textArray = banner.text.split('\n').filter((element) => element);

        if (textArray.length > 1) {
          textArray.forEach((str, i) => {
            textArray[i] = str.trim();
          });
          banner.text = textArray;
        }
      }

      return banner;
    }
  },

  computed: {
    uiBannerIndividual() {
      return getIndividualBanners(this.$store);
    },

    bannerSetting() {
      return this.$store.getters['management/all'](MANAGEMENT.SETTING).find((s) => s.id === SETTING.BANNERS);
    },

    bannerStyle() {
      return {
        color:              this.banner.color,
        'background-color': this.banner.background,
        'text-align':       this.banner.textAlignment,
        'font-weight':      this.banner.fontWeight ? 'bold' : '',
        'font-style':       this.banner.fontStyle ? 'italic' : '',
        'font-size':        this.banner.fontSize,
        'text-decoration':  this.banner.textDecoration ? 'underline' : ''
      };
    },
    dialogStyle() {
      return {
        color:              this.banner.color,
        'background-color': this.banner.background
      };
    },
    showBanner() {
      if (!this.banner?.text && !this.banner?.background) {
        return false;
      }

      if (this.header) {
        return this.showHeader;
      } else if (this.consent) {
        return this.showConsent;
      } else if (this.footer) {
        return this.showFooter;
      }

      return null;
    },
    isTextAnArray() {
      return Array.isArray(this.banner?.text);
    },
    showAsDialog() {
      return this.consent && !!this.banner.button;
    },

    // ID to place on the Banner DIV
    id() {
      if (this.header) {
        return 'banner-header';
      } else if (this.consent) {
        return 'banner-consent';
      } else if (this.footer) {
        return 'banner-footer';
      }

      return 'banner';
    }
  },

  watch: {
    bannerSetting: {
      deep: true,
      handler(neu) {
        if (neu?.value && neu.value !== '') {
          try {
            const parsed = JSON.parse(neu.value);

            overlayIndividualBanners(parsed, this.uiBannerIndividual);

            const {
              bannerHeader, bannerFooter, bannerConsent, banner, showHeader, showFooter, showConsent
            } = parsed;
            let bannerContent = parsed?.banner || {};

            if (isEmpty(banner)) {
              if (showHeader && this.header) {
                bannerContent = this.handleLineBreaksConsentText(bannerHeader) || {};
              } else if (showConsent && this.consent) {
                bannerContent = this.handleLineBreaksConsentText(bannerConsent) || {};
              } else if (showFooter && this.footer) {
                bannerContent = this.handleLineBreaksConsentText(bannerFooter) || {};
              } else {
                bannerContent = {};
              }
            }

            this.showHeader = showHeader === 'true';
            this.showFooter = showFooter === 'true';
            this.showConsent = showConsent === 'true';
            this.banner = bannerContent;
          } catch {}
        }
      },
      immediate: true
    },

  }
};
</script>

<template>
  <div
    v-if="showBanner"
    :id="id"
  >
    <div
      v-if="!showAsDialog"
      class="banner"
      data-testid="fixed__banner"
      :style="bannerStyle"
      :class="{'banner-consent': consent, 'banner-text': !!banner.text}"
    >
      <!-- text as array to support line breaks programmatically rather than just exposing HTML -->
      <div v-if="isTextAnArray">
        <div
          v-for="(text, index) in banner.text"
          :key="index"
          class="array-row"
        >
          {{ text }}
        </div>
      </div>
      <div
        v-else-if="banner.text"
        class="single-row"
      >
        {{ banner.text }}
      </div>
      <div
        v-else-if="banner.html"
        v-clean-html="banner.html"
        class="single-row"
      />
    </div>
    <div v-else-if="showDialog">
      <div class="banner-dialog-glass" />
      <div class="banner-dialog">
        <div
          class="banner-dialog-frame"
          :style="dialogStyle"
        >
          <div
            class="banner"
            :style="bannerStyle"
          >
            <!-- text as array to support line breaks programmatically rather than just exposing HTML -->
            <div v-if="isTextAnArray">
              <div
                v-for="(text, index) in banner.text"
                :key="index"
                class="array-row"
              >
                {{ text }}
              </div>
            </div>
            <div
              v-else-if="banner.text"
              class="single-row"
            >
              {{ banner.text }}
            </div>
            <div
              v-else-if="banner.html"
              v-clean-html="banner.html"
              class="single-row"
            />
          </div>
          <RcButton
            variant="solid"
            size="large"
            data-testid="login-confirmation-accept-button"
            @click="hideDialog()"
          >
            {{ banner.button }}
          </RcButton>
        </div>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
  .banner {
    line-height: 2em;
    width: 100%;

    &.banner-text {
      padding: 0 20px;
      text-align: center;
    }

    &.banner-consent {
      height: unset;
      min-height: 2em;
      overflow: hidden;
    }
  }
  .banner-dialog, .banner-dialog-glass {
    position: absolute;
    top: 0px;
    left: 0px;
    width: 100vw;
    height: 100vh;
  }
  .banner-dialog-glass {
    z-index: 5000;
    background-color: var(--default);
    opacity: 0.75;
  }
  .banner-dialog {
    z-index: 5001;
    display: flex;
    align-items: center;
    justify-content: center;

    .banner-dialog-frame {
      border: 2px solid var(--border);
      display: flex;
      align-items: center;
      flex-direction: column;
      padding: 20px;
      height: fit-content;
      width: fit-content;
      min-width: 50%;
      max-width: 80%;
      max-height: 90%;

      .banner {
        height: initial;
        overflow-y: auto;
      }

      button {
        margin-top: 10px;
        max-width: 50%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        width: fit-content;
      }
    }
  }
</style>
